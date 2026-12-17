alter table search_private.semantic_sources drop constraint semantic_sources_kind_check,
  add constraint semantic_sources_kind_check check (kind in ('course','event','note','guide','document','intake'));

create function search_private.sync_semantic_intake() returns trigger
language plpgsql security definer set search_path='' as $$
declare body text;
begin
  if tg_op <> 'DELETE' then body:=search_private.intake_profile_text(new.answers); end if;
  if tg_op='UPDATE' then
    if old.id=new.id and old.workspace_id=new.workspace_id and body=search_private.intake_profile_text(old.answers)
      and search_private.intake_profile_names(old.answers)=search_private.intake_profile_names(new.answers) then return null; end if;
  end if;
  if tg_op <> 'INSERT' then
    delete from search_private.semantic_sources where kind='intake' and source_id=old.id;
  end if;
  if nullif(btrim(body),'') is not null then
    insert into search_private.semantic_sources(kind,source_id,workspace_id) values('intake',new.id,new.workspace_id);
  end if;
  return null;
end;
$$;
revoke all on function search_private.sync_semantic_intake() from public,anon,authenticated;
create trigger semantic_intake_lifecycle after insert or delete on public.instructor_intakes for each row
  execute function search_private.sync_semantic_intake();
create trigger semantic_intake_change after update of id,workspace_id,answers on public.instructor_intakes
  for each row when (row(old.id,old.workspace_id,old.answers) is distinct from row(new.id,new.workspace_id,new.answers))
  execute function search_private.sync_semantic_intake();
insert into search_private.semantic_sources(kind,source_id,workspace_id)
  select 'intake',id,workspace_id from public.instructor_intakes where nullif(btrim(search_private.intake_profile_text(answers)),'') is not null;

create or replace function search_private.visible_semantic_sources(p_user uuid,p_workspace uuid,p_types text[])
returns table(generation uuid,source_type text,source_id text,title text,snippet text,url text)
language sql stable security invoker set search_path='' as $$
  with allowed as materialized (
    select s.* from search_private.semantic_sources s
    where s.workspace_id=p_workspace and exists(select from public.workspace_members m
      where m.workspace_id=p_workspace and m.user_id=p_user and m.role::text in ('user','viewer','operator','admin','super_admin'))
      and (p_types is null or (case s.kind when 'course' then 'course' when 'event' then 'schedule' when 'intake' then 'teacher' else 'document' end)=any(p_types))
      and (s.kind<>'guide' or (select public.personnel_access(p_workspace,p_user)))
  )
  select s.generation,'course',c.id::text,c.name,concat_ws(' · ',c.instructor_name,nullif(c.cohort,'')||'기'),'/services/course-operations/'||c.id
    from allowed s join public.courses c on s.kind='course' and s.source_id=c.id and s.workspace_id=c.workspace_id
  union all select s.generation,'schedule',e.id::text,e.title,e.event_date::text,'/calendar?date='||e.event_date
    from allowed s join public.shared_calendar_events e on s.kind='event' and s.source_id=e.id and s.workspace_id=e.workspace_id
  union all select s.generation,'document','note:'||n.id||':0',n.summary,'업무 노트','/services/tools/notes/'||n.id
    from allowed s join public.workspace_notes n on s.kind='note' and s.source_id=n.id and s.workspace_id=n.workspace_id
  union all select s.generation,'document','guide:'||g.id||':0',g.title,'안내 페이지','/services/guide-pages/'||g.id
    from allowed s join public.workspace_guide_pages g on s.kind='guide' and s.source_id=g.id and s.workspace_id=g.workspace_id
  union all select s.generation,'document','document:'||d.id||':0',d.title,'강의 문서','/services/instagram-management/documents/'||d.id
    from allowed s join public.course_documents d on s.kind='document' and s.source_id=d.id and s.workspace_id=d.workspace_id
    join public.courses c on c.id=d.course_id and c.workspace_id=d.workspace_id where d.deleted_at is null
  union all select s.generation,'teacher','intake:'||i.id,i.title,concat_ws(' · ','강사 정보 입력서',nullif(c.name,'')),
    '/services/instructor-intakes/'||i.id
    from allowed s join public.instructor_intakes i on s.kind='intake' and i.id=s.source_id and i.workspace_id=s.workspace_id
    left join public.courses c on c.id=i.course_id and c.workspace_id=i.workspace_id;
$$;

create or replace function search_private.semantic_input(p_generation uuid)
returns table(body text,identifiers text[],format text,title text)
language sql stable security invoker set search_path='' as $$
  with target as materialized (select * from search_private.semantic_sources where generation=p_generation)
  select concat_ws(chr(10),x.name,x.course_differentiation),array[x.instructor_name,x.instructor_nickname],'text',''
    from target s join public.courses x on s.kind='course' and x.id=s.source_id and x.workspace_id=s.workspace_id
  union all select concat_ws(chr(10),x.title,x.event_date,x.notes),array[]::text[],'text',''
    from target s join public.shared_calendar_events x on s.kind='event' and x.id=s.source_id and x.workspace_id=s.workspace_id
  union all select x.search_text,array[x.author_name],'text',''
    from target s join public.workspace_notes x on s.kind='note' and x.id=s.source_id and x.workspace_id=s.workspace_id
  union all select case when g.editor_mode='html' then g.html_source else search_private.editor_text(g.content) end,
    array[g.created_by_name,g.updated_by_name],case when g.editor_mode='html' then 'html' else 'text' end,g.title
    from target s join public.workspace_guide_pages g on s.kind='guide' and g.id=s.source_id and g.workspace_id=s.workspace_id
  union all select search_private.editor_text(d.content),array[d.instructor_name], 'text',d.title
    from target s join public.course_documents d on s.kind='document' and d.id=s.source_id and d.workspace_id=s.workspace_id
    join public.courses c on c.id=d.course_id and c.workspace_id=d.workspace_id where d.deleted_at is null
  union all select search_private.intake_profile_text(i.answers),search_private.intake_profile_names(i.answers),'text',''
    from target s join public.instructor_intakes i on s.kind='intake' and i.id=s.source_id and i.workspace_id=s.workspace_id;
$$;

create or replace function public.claim_search_source_v2(p_workspace uuid,p_model text,p_dimensions int)
returns table(generation uuid,token uuid,body text,identifiers text[],format text,title text)
language sql volatile security invoker set search_path='' as $$
  select c.generation,c.token,i.body,i.identifiers,i.format,i.title
  from search_private.claim_semantic_generation(p_workspace,p_model,p_dimensions,array['course','event','note','guide','document','intake']) c
  cross join lateral search_private.semantic_input(c.generation) i;
$$;

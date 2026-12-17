-- Members of the same class/status share an embedding. Student identities
-- and payment details are read only when resolving an authorized result.
create function search_private.student_group(p_order_roster boolean,v jsonb) returns text
language sql immutable parallel safe set search_path='' as $$
  select case when p_order_roster is not true then 'student_roster'
    when v->'partialRefunded'='true'::jsonb or v->>'refundSource'='partial_refund' then 'student_partial'
    when jsonb_typeof(v->'refundedAt')='string' and v->>'refundedAt'<>'' then
      case when v->>'refundSource' is distinct from 'before_webinar_payment'
        and (v->>'refundSource' is distinct from 'order_roster_review' or v->>'refundAmount' ~ '^[0-9]{1,13}([.][0-9]{1,2})?$')
        then 'student_refund' end
    else 'student_paid' end;
$$;
revoke all on function search_private.student_group(boolean,jsonb) from public,anon,authenticated;
grant execute on function search_private.student_group(boolean,jsonb) to service_role;

create view search_private.student_contexts with (security_invoker=true) as
  with available(kind,source_id,workspace_id,course_name,roster_name,instructor,nickname,cohort,webinar) as (
    select 'student_free',c.id,c.workspace_id,c.name,null::text,c.instructor_name,c.instructor_nickname,c.cohort,c.free_webinar_at
      from public.course_free_students f join public.courses c on c.id=f.course_id
      where jsonb_typeof(f.rows)='array' and jsonb_array_length(f.rows)>0
    union all
    select g.kind,j.id,j.workspace_id,c.name,j.name,c.instructor_name,c.instructor_nickname,c.cohort,c.free_webinar_at
      from public.course_jobs j left join public.courses c on c.id=j.course_id and c.workspace_id=j.workspace_id
      cross join lateral (
        select distinct search_private.student_group(j.is_order_roster,e.normalized_values) kind
        from public.job_enrollments e where e.job_id=j.id and e.version=j.latest_version
      ) g where g.kind is not null and (j.course_id is null or c.id is not null)
  ), labels(kind,label,body) as (values
    ('student_free','무료 수강생','무료 강의나 웨비나에 참가를 신청한 사람'),
    ('student_paid','결제자','유료 수업의 수강료를 결제한 사람'),
    ('student_partial','부분환불자','결제 금액의 일부를 돌려받고 수업에 남아 있는 사람'),
    ('student_refund','환불자','유료 수업을 취소하고 환불자 명단으로 이동한 사람'),
    ('student_roster','수강생','일반 수강생 명단에 등록된 사람')
  )
  select a.*,l.label,l.body,concat_ws(' · ',nullif(a.course_name,''),nullif(regexp_replace(a.cohort,'기$',''),'')||'기',l.label) title,
    array[a.instructor,a.nickname] identifiers
  from available a join labels l using(kind);
revoke all on search_private.student_contexts from public,anon,authenticated;
grant select on search_private.student_contexts to service_role;

alter table search_private.semantic_sources drop constraint semantic_sources_kind_check,
  add constraint semantic_sources_kind_check check(kind in ('course','event','note','guide','document','intake','link','course_info',
    'student_free','student_paid','student_partial','student_refund','student_roster'));

create or replace view search_private.semantic_origin_inputs with (security_invoker=true) as
  select 'course'::text kind, c.id source_id, c.workspace_id,
    concat_ws(chr(10),c.name,c.course_differentiation) body,
    array[c.instructor_name,c.instructor_nickname] identifiers,'text'::text format,''::text title
  from public.courses c
  union all select 'event',e.id,e.workspace_id,concat_ws(chr(10),e.title,e.event_date,e.notes),
    array[]::text[],'text','' from public.shared_calendar_events e
  union all select 'note',n.id,n.workspace_id,n.search_text,array[n.author_name],'text','' from public.workspace_notes n
  union all select 'guide',g.id,g.workspace_id,
    case when g.editor_mode='html' then g.html_source else search_private.editor_text(g.content) end,
    array[g.created_by_name,g.updated_by_name],case when g.editor_mode='html' then 'html' else 'text' end,g.title
    from public.workspace_guide_pages g
  union all select 'document',d.id,d.workspace_id,search_private.editor_text(d.content),array[d.instructor_name],'text',d.title
    from public.course_documents d join public.courses c on c.id=d.course_id and c.workspace_id=d.workspace_id where d.deleted_at is null
  union all select 'intake',i.id,i.workspace_id,p.body,search_private.intake_profile_names(i.answers),'text',''
    from public.instructor_intakes i cross join lateral (select search_private.intake_profile_text(i.answers) body) p
    where nullif(btrim(p.body),'') is not null
  union all select 'link',r.source_id,r.workspace_id,r.body,r.identifiers,'text',r.title from search_private.registered_course_links r
  union all select 'course_info',c.id,c.workspace_id,p.body,array[c.instructor_name,c.instructor_nickname],'text',c.name
    from public.courses c cross join lateral (select search_private.curriculum_search_text(c.course_differentiation,c.paid_course_sessions,c.paid_course_gifts) body) p
    where p.body<>''
  union all select g.kind,g.source_id,g.workspace_id,g.body,g.identifiers,'text',g.title from search_private.student_contexts g;

create function search_private.refresh_student_context(parent uuid,is_free boolean) returns void
language plpgsql security definer set search_path='' set plan_cache_mode='force_custom_plan' as $$
declare item record; present text[]:='{}';
begin
  lock table search_private.semantic_sources in row exclusive mode;
  perform pg_advisory_xact_lock(hashtextextended('dashboard-student-context:'||parent,0));
  for item in
    select c.kind,c.workspace_id,s.generation,s.workspace_id=c.workspace_id and s.source_digest=search_private.raw_semantic_digest(
      row(c.kind,c.source_id,c.workspace_id,c.body,c.identifiers,'text',c.title)::search_private.semantic_origin_inputs) as unchanged
    from search_private.student_contexts c left join search_private.semantic_sources s using(kind,source_id)
    where c.source_id=parent and (c.kind='student_free')=is_free
  loop
    present:=array_append(present,item.kind);
    if item.unchanged then continue; end if;
    if item.generation is not null then delete from search_private.semantic_sources where generation=item.generation; end if;
    insert into search_private.semantic_sources(kind,source_id,workspace_id) values(item.kind,parent,item.workspace_id);
  end loop;
  delete from search_private.semantic_sources where source_id=parent and kind=any(case when is_free then array['student_free']
      else array['student_paid','student_partial','student_refund','student_roster'] end) and not(kind=any(present));
end;
$$;

create function search_private.sync_student_parent() returns trigger
language plpgsql security definer set search_path='' as $$
declare p uuid; before_id uuid; after_id uuid; j record;
begin
  if tg_table_name='course_free_students' then
    if tg_op<>'INSERT' then before_id:=old.course_id; end if;
    if tg_op<>'DELETE' then after_id:=new.course_id; end if;
  else
    if tg_op<>'INSERT' then before_id:=old.id; end if;
    if tg_op<>'DELETE' then after_id:=new.id; end if;
  end if;
  for p in select distinct id from unnest(array[before_id,after_id]) ids(id) where id is not null order by id
  loop
    perform search_private.refresh_student_context(p,tg_table_name<>'course_jobs');
    if tg_table_name='courses' then
      for j in select id from public.course_jobs where course_id=p order by id loop
        perform search_private.refresh_student_context(j.id,false);
      end loop;
    end if;
  end loop;
  return null;
end;
$$;

-- Bulk imports touch many students of the same job. Reconcile each affected
-- job once per statement, including the old job when an enrollment moves.
create function search_private.sync_student_enrollments() returns trigger
language plpgsql security definer set search_path='' as $$
declare j record;
begin
  if tg_op='INSERT' then
    for j in select distinct job_id from new_rows order by job_id loop
      perform search_private.refresh_student_context(j.job_id,false);
    end loop;
  elsif tg_op='DELETE' then
    for j in select distinct job_id from old_rows order by job_id loop
      perform search_private.refresh_student_context(j.job_id,false);
    end loop;
  else
    -- Names, phone numbers, and notes do not affect group membership. The
    -- presence of a (job, version, status) tuple is enough for a shared vector.
    for j in
      with before_update as (
        select job_id,version,search_private.student_group(true,normalized_values) kind from old_rows
      ), after_update as (
        select job_id,version,search_private.student_group(true,normalized_values) kind from new_rows
      ), changed as (
        (select * from before_update except select * from after_update)
        union all (select * from after_update except select * from before_update)
      )
      select distinct job_id from changed order by job_id
    loop
      perform search_private.refresh_student_context(j.job_id,false);
    end loop;
  end if;
  return null;
end;
$$;
revoke all on function search_private.refresh_student_context(uuid,boolean),
  search_private.sync_student_parent(),search_private.sync_student_enrollments() from public,anon,authenticated;
create trigger search_student_free_context after insert or delete or update of course_id,rows on public.course_free_students
  for each row execute function search_private.sync_student_parent();
create trigger search_student_job_context after insert or delete or update of id,workspace_id,course_id,is_order_roster,latest_version on public.course_jobs
  for each row execute function search_private.sync_student_parent();
create trigger search_student_course_context after insert or delete or update of id,name,workspace_id,instructor_name,instructor_nickname,cohort on public.courses
  for each row execute function search_private.sync_student_parent();
create trigger search_student_members_insert after insert on public.job_enrollments referencing new table as new_rows
  for each statement execute function search_private.sync_student_enrollments();
create trigger search_student_members_update after update on public.job_enrollments referencing old table as old_rows new table as new_rows
  for each statement execute function search_private.sync_student_enrollments();
create trigger search_student_members_delete after delete on public.job_enrollments referencing old table as old_rows
  for each statement execute function search_private.sync_student_enrollments();
insert into search_private.semantic_sources(kind,source_id,workspace_id)
  select kind,source_id,workspace_id from search_private.student_contexts;

create function search_private.student_context_members(ws uuid,group_kind text,parent uuid,max_hits int)
returns table(source_id text,title text,snippet text,url text)
language plpgsql stable security invoker set search_path='' set plan_cache_mode='force_custom_plan' as $$
begin
  if max_hits is null or max_hits not between 1 and 100 then return; end if;
  if group_kind='student_free' then
    return query select 'free:'||c.id||':'||v.n,coalesce(nullif(search_private.plain(v.a->>'username'),''),'수강생'),
      '무료 수강생 · '||c.name,'/services/course-operations/'||c.id||'/free-students'
    from public.course_free_students f join public.courses c on c.id=f.course_id and c.workspace_id=ws
    cross join lateral jsonb_array_elements(f.rows) with ordinality v(a,n)
    where f.course_id=parent order by v.n limit max_hits;
  else
    return query select 'enrollment:'||e.id,coalesce(case when jsonb_typeof(e.normalized_values->'refundedAt')='string'
        and e.normalized_values->>'refundedAt'<>'' and coalesce(e.normalized_values->>'refundSource','')=''
        and e.normalized_values->'partialRefunded' is distinct from 'true'::jsonb then nullif(btrim(e.normalized_values->>'refundStudentName'),'') end,
        nullif(btrim(e.normalized_values->>'studentName'),''),nullif(btrim(e.normalized_values->>'customerName'),''),'수강생'),
      concat_ws(' · ',coalesce(nullif(c.name,''),j.name),case group_kind when 'student_paid' then '결제자'
        when 'student_partial' then '부분환불자' when 'student_refund' then '환불자' else '수강생' end),
      (case when j.is_order_roster and c.id is not null then '/services/course-operations/students-settlements/'||c.id||'?tab=paid-students'
        else '/services/course-roster/'||j.id end)||'#enrollment-'||e.id
    from public.course_jobs j left join public.courses c on c.id=j.course_id and c.workspace_id=ws
    join public.job_enrollments e on e.job_id=j.id and e.version=j.latest_version
    where j.id=parent and j.workspace_id=ws and (j.course_id is null or c.id is not null)
      and search_private.student_group(j.is_order_roster,e.normalized_values)=group_kind
    order by e.id limit max_hits;
  end if;
end;
$$;
revoke all on function search_private.student_context_members(uuid,text,uuid,int) from public,anon,authenticated;
grant execute on function search_private.student_context_members(uuid,text,uuid,int) to service_role;

create or replace function search_private.visible_semantic_sources(p_user uuid,p_workspace uuid,p_types text[])
returns table(generation uuid,source_type text,source_id text,title text,snippet text,url text)
language sql stable security invoker set search_path='' as $$
  with allowed as materialized (
    select s.* from search_private.semantic_sources s
    where s.workspace_id=p_workspace and exists(select from public.workspace_members m
      where m.workspace_id=p_workspace and m.user_id=p_user and m.role::text in ('user','viewer','operator','admin','super_admin'))
      and (p_types is null or (case s.kind when 'course' then 'course' when 'event' then 'schedule' when 'intake' then 'teacher' when 'link' then 'link' when 'course_info' then 'course_info' when 'student_free' then 'student' when 'student_paid' then 'student' when 'student_partial' then 'student' when 'student_refund' then 'student' when 'student_roster' then 'student' else 'document' end)=any(p_types))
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
    left join public.courses c on c.id=i.course_id and c.workspace_id=i.workspace_id
  union all select s.generation,'link',r.course_id||':'||r.col,r.title,r.snippet,
    '/services/course-operations/'||r.course_id||'#'||r.anchor
    from allowed s join search_private.registered_course_links r on s.kind='link'
      and r.course_id=s.link_course_id and r.col=s.link_col and r.workspace_id=s.workspace_id
  union all select s.generation,'course_info','info:'||c.id,c.name||' · 강의 정보',c.instructor_name,
    '/services/course-operations/'||c.id||'/information'
    from allowed s join public.courses c on s.kind='course_info' and c.id=s.source_id and c.workspace_id=s.workspace_id
  union all select s.generation,'student',g.kind||':'||g.source_id,g.title,g.label,''::text
    from allowed s join search_private.student_contexts g on s.kind=g.kind and s.source_id=g.source_id and s.workspace_id=g.workspace_id;
$$;

create or replace function public.claim_search_source_v2(p_workspace uuid,p_model text,p_dimensions int)
returns table(generation uuid,token uuid,body text,identifiers text[],format text,title text)
language sql volatile security invoker set search_path='' as $$
  select c.generation,c.token,i.body,i.identifiers,i.format,i.title
  from search_private.claim_semantic_generation(p_workspace,p_model,p_dimensions,array['course','event','note','guide','document','intake','link','course_info','student_free','student_paid','student_partial','student_refund','student_roster']) c
  cross join lateral search_private.semantic_input(c.generation) i;
$$;

create or replace function public.match_search(p_user uuid,p_workspace uuid,p_model text,p_dimensions int,
  p_vector extensions.vector,p_types text[],p_limit int,p_min_similarity float8)
returns table(source_type text,source_id text,title text,snippet text,url text,similarity float8)
language sql stable security invoker set search_path='' as $$
  with ranked as materialized (
    select s.source_type,s.source_id,s.title,s.snippet,s.url,score.similarity,webinar.days
    from search_private.visible_semantic_sources(p_user,p_workspace,p_types) s
    left join public.course_jobs j on j.workspace_id=p_workspace and j.id=case
      when s.source_type='student' and split_part(s.source_id,':',1)<>'student_free' then split_part(s.source_id,':',2)::uuid end
    left join public.courses course on s.source_type in ('link','course_info','student') and course.workspace_id=p_workspace
      and course.id=case when s.source_type='link' then split_part(s.source_id,':',1)::uuid
        when s.source_type='course_info' and s.source_id like 'info:%' then split_part(s.source_id,':',2)::uuid
        when s.source_type='student' and split_part(s.source_id,':',1)='student_free' then split_part(s.source_id,':',2)::uuid
        else j.course_id end
    cross join lateral (select (course.free_webinar_at at time zone 'Asia/Seoul')::date-(now() at time zone 'Asia/Seoul')::date days) webinar
    cross join lateral (select max(case when v.dimensions=p_dimensions and extensions.vector_dims(p_vector)=p_dimensions
      and extensions.vector_norm(p_vector)>0 then 1-(v.embedding operator(extensions.<=>) p_vector) end) similarity
      from search_private.semantic_vectors v where v.generation=s.generation and v.model=p_model and v.dimensions=p_dimensions) score
    where p_limit between 1 and 100 and p_min_similarity between -1 and 1 and score.similarity>=p_min_similarity
    order by score.similarity desc,s.source_type,case when webinar.days>=0 then 0 when webinar.days<0 then 1 else 2 end,
        abs(webinar.days),s.source_id limit least(greatest(p_limit,0),100)
  ), expanded as (
    select r.source_type,r.source_id,r.title,r.snippet,r.url,r.similarity,r.days,r.source_id parent,0::bigint pos
      from ranked r where r.source_type<>'student'
    union all
    select r.source_type,m.source_id,m.title,m.snippet,m.url,r.similarity,r.days,r.source_id,m.ordinality
      from ranked r cross join lateral search_private.student_context_members(p_workspace,split_part(r.source_id,':',1),
        case when r.source_type='student' then split_part(r.source_id,':',2)::uuid end,p_limit) with ordinality m
      where r.source_type='student'
  )
  select source_type,source_id,title,snippet,url,similarity from expanded
    order by similarity desc,source_type,case when days>=0 then 0 when days<0 then 1 else 2 end,abs(days),parent,pos
    limit least(greatest(p_limit,0),100);
$$;
notify pgrst,'reload schema';

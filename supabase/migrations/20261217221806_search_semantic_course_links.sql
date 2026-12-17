-- Keep one generation per registered destination. Its public result key is
-- identical to the keyword result, and the original address stays in the course.
alter table search_private.semantic_sources drop constraint semantic_sources_kind_check,
  add constraint semantic_sources_kind_check check(kind in ('course','event','note','guide','document','intake','link')),
  add column link_course_id uuid, add column link_col text,
  add constraint semantic_link_identity check(case when kind='link' then
    link_course_id is not null and link_col is not null and source_id=md5('course-link:'||link_course_id||':'||link_col)::uuid
    else link_course_id is null and link_col is null end);
create index semantic_links_by_course on search_private.semantic_sources(link_course_id,link_col) where kind='link';

create view search_private.registered_course_links with(security_invoker=true) as
  select c.workspace_id,c.id course_id,l.col,md5('course-link:'||c.id||':'||l.col)::uuid source_id,
    c.name||' · '||l.label title,c.instructor_name snippet,l.anchor,
    concat_ws(' ',l.label,nullif(l.aliases,''),case l.col
      when 'course_viewing_link' then '실시간 방송을 어디서 볼 수 있나요'
      when 'replay_guide_link' then '놓친 방송을 다시 시청하려면'
      when 'encore_zoom_url' then '앵콜 수업에 참여하는 방법'
      when 'basic_payment_page_link' then '강의 수강료를 결제하려면'
      when 'landing_page_link' then '무료 강의를 신청하려면'
      when 'inquiry_link' then '문의는 어디로 하면 되나요'
      when 'paid_kakao_room_link' then '결제한 수강생들의 대화방에 들어가려면'
      when 'free_kakao_room_1_link' then '무료 강의 단체 채팅에 참여하려면' end) body,
    array[c.instructor_name,c.instructor_nickname] identifiers
  from public.courses c cross join lateral search_private.course_link_fields(c) l where l.registered;
revoke all on search_private.registered_course_links from public,anon,authenticated;
grant select on search_private.registered_course_links to service_role;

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
  union all select 'link',r.source_id,r.workspace_id,r.body,r.identifiers,'text',r.title from search_private.registered_course_links r;

create or replace function search_private.stamp_semantic_source() returns trigger
language plpgsql security definer set search_path='' set plan_cache_mode='force_custom_plan' as $$
begin
  if new.kind='link' then
    select r.course_id,r.col,search_private.raw_semantic_digest(
      row('link',r.source_id,r.workspace_id,r.body,r.identifiers,'text',r.title)::search_private.semantic_origin_inputs)
    into new.link_course_id,new.link_col,new.source_digest from search_private.registered_course_links r
    where r.workspace_id=new.workspace_id and r.source_id=new.source_id
      and (new.link_course_id is null or r.course_id=new.link_course_id);
  else
    select search_private.semantic_source_digest(o) into new.source_digest from search_private.semantic_origin_inputs o
      where (o.kind,o.source_id,o.workspace_id)=(new.kind,new.source_id,new.workspace_id);
  end if;
  if not found then return null; end if;
  return new;
end;
$$;

create or replace function search_private.semantic_input(p_generation uuid)
returns table(body text,identifiers text[],format text,title text)
language plpgsql stable security invoker set search_path='' set plan_cache_mode='force_custom_plan' as $$
declare origin search_private.semantic_sources;
begin
  select s.* into origin from search_private.semantic_sources s where s.generation=p_generation;
  if not found then return; end if;
  if origin.kind='link' then
    return query select r.body,r.identifiers,'text'::text,r.title from search_private.registered_course_links r
      where r.course_id=origin.link_course_id and r.workspace_id=origin.workspace_id and r.col=origin.link_col;
  else
    return query select o.body,o.identifiers,o.format,o.title from search_private.semantic_origin_inputs o
      where o.kind=origin.kind and o.source_id=origin.source_id and o.workspace_id=origin.workspace_id;
  end if;
end;
$$;

create function search_private.refresh_semantic_course_links(course uuid) returns void
language plpgsql security definer set search_path='' as $$
declare item record; registered text[]:='{}';
begin
  lock table search_private.semantic_sources in row exclusive mode;
  perform pg_advisory_xact_lock(hashtextextended('search-course-links:'||course,0));
  for item in select r.col,r.source_id,r.workspace_id,s.generation,
    s.workspace_id=r.workspace_id and s.source_digest=search_private.raw_semantic_digest(
      row('link',r.source_id,r.workspace_id,r.body,r.identifiers,'text',r.title)::search_private.semantic_origin_inputs) as unchanged
    from search_private.registered_course_links r left join search_private.semantic_sources s on s.kind='link' and s.source_id=r.source_id
    where r.course_id=course
  loop
    registered:=array_append(registered,item.col);
    if item.unchanged then continue; end if;
    if item.generation is not null then delete from search_private.semantic_sources where generation=item.generation; end if;
    insert into search_private.semantic_sources(kind,source_id,workspace_id,link_course_id,link_col)
      values('link',item.source_id,item.workspace_id,course,item.col);
  end loop;
  delete from search_private.semantic_sources where kind='link' and link_course_id=course and not(link_col=any(registered));
end;
$$;
revoke all on function search_private.refresh_semantic_course_links(uuid) from public,anon,authenticated;

create function search_private.sync_semantic_course_links() returns trigger
language plpgsql security definer set search_path='' as $$
declare prior uuid; current_id uuid; course uuid;
begin
  if tg_table_name='courses' then
    if tg_op<>'INSERT' then prior:=old.id; end if;
    if tg_op<>'DELETE' then current_id:=new.id; end if;
  else
    if tg_op<>'INSERT' then prior:=old.course_id; end if;
    if tg_op<>'DELETE' then current_id:=new.course_id; end if;
  end if;
  for course in select distinct id from unnest(array[prior,current_id]) u(id) where id is not null order by id loop
    perform search_private.refresh_semantic_course_links(course);
  end loop;
  return null;
end;
$$;
revoke all on function search_private.sync_semantic_course_links() from public,anon,authenticated;
create trigger semantic_course_links_changed after insert or delete or update of
  basic_payment_page_link,communication_room_link,communication_room_short_link,course_canva_link,course_materials_link,
  course_viewing_link,custom_links,encore_zoom_url,free_gift_folder_link,free_gift_link,
  free_gift_short_link,free_kakao_room_1_link,free_kakao_room_1_short_link,free_kakao_room_2_link,free_kakao_room_2_short_link,
  google_ad_short_link,google_landing_page_link,google_landing_page_qr_link,id,inquiry_link,
  instructor_name,instructor_nickname,kakao_ad_short_link,landing_page_link,landing_page_qr_link,
  name,naver_ad_short_link,paid_chat_question_form_link,paid_chat_question_responses_link,paid_kakao_room_2_link,
  paid_kakao_room_link,payment_guide_short_link,payment_link,pre_question_form_link,pre_question_responses_link,
  replay_guide_link,replay_guide_short_link,webinar_youtube_live_url,workspace_id
  on public.courses for each row execute function search_private.sync_semantic_course_links();
create trigger semantic_ad_links_changed after insert or delete or update of course_id,variant,published
  on public.course_ad_landings for each row execute function search_private.sync_semantic_course_links();
create trigger semantic_post_sales_links_changed after insert or delete or update of course_id,public_enabled,public_url
  on public.course_post_sales_pages for each row execute function search_private.sync_semantic_course_links();
insert into search_private.semantic_sources(kind,source_id,workspace_id,link_course_id,link_col)
  select 'link',r.source_id,r.workspace_id,r.course_id,r.col from search_private.registered_course_links r;

create or replace function search_private.visible_semantic_sources(p_user uuid,p_workspace uuid,p_types text[])
returns table(generation uuid,source_type text,source_id text,title text,snippet text,url text)
language sql stable security invoker set search_path='' as $$
  with allowed as materialized (
    select s.* from search_private.semantic_sources s
    where s.workspace_id=p_workspace and exists(select from public.workspace_members m
      where m.workspace_id=p_workspace and m.user_id=p_user and m.role::text in ('user','viewer','operator','admin','super_admin'))
      and (p_types is null or (case s.kind when 'course' then 'course' when 'event' then 'schedule' when 'intake' then 'teacher' when 'link' then 'link' else 'document' end)=any(p_types))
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
      and r.course_id=s.link_course_id and r.col=s.link_col and r.workspace_id=s.workspace_id;
$$;

create or replace function public.claim_search_source_v2(p_workspace uuid,p_model text,p_dimensions int)
returns table(generation uuid,token uuid,body text,identifiers text[],format text,title text)
language sql volatile security invoker set search_path='' as $$
  select c.generation,c.token,i.body,i.identifiers,i.format,i.title
  from search_private.claim_semantic_generation(p_workspace,p_model,p_dimensions,array['course','event','note','guide','document','intake','link']) c
  cross join lateral search_private.semantic_input(c.generation) i;
$$;

create or replace function public.read_search_source_batch(p_workspace uuid,p_after uuid,p_limit int)
returns table(generation uuid,kind text,body text,identifiers text[],format text,title text)
language sql stable security invoker set search_path='' as $$
  with page as materialized (
    select s.generation,s.kind from search_private.semantic_sources s
    where s.workspace_id=p_workspace and (p_after is null or s.generation>p_after) and p_limit between 1 and 100
    order by s.generation limit least(greatest(p_limit,0),100)
  )
  select p.generation,p.kind,i.body,i.identifiers,i.format,i.title from page p
    cross join lateral search_private.semantic_input(p.generation) i order by p.generation;
$$;

create or replace function public.match_search(p_user uuid,p_workspace uuid,p_model text,p_dimensions int,
  p_vector extensions.vector,p_types text[],p_limit int,p_min_similarity float8)
returns table(source_type text,source_id text,title text,snippet text,url text,similarity float8)
language sql stable security invoker set search_path='' as $$
  select s.source_type,s.source_id,s.title,s.snippet,s.url,score.similarity
    from search_private.visible_semantic_sources(p_user,p_workspace,p_types) s
    left join public.courses course on s.source_type='link' and course.workspace_id=p_workspace
      and course.id=case when s.source_type='link' then split_part(s.source_id,':',1)::uuid end
    cross join lateral (select (course.free_webinar_at at time zone 'Asia/Seoul')::date-(now() at time zone 'Asia/Seoul')::date days) webinar
    cross join lateral (select max(case when v.dimensions=p_dimensions and extensions.vector_dims(p_vector)=p_dimensions
      and extensions.vector_norm(p_vector)>0 then 1-(v.embedding operator(extensions.<=>) p_vector) end) similarity
      from search_private.semantic_vectors v where v.generation=s.generation and v.model=p_model and v.dimensions=p_dimensions) score
    where p_limit between 1 and 100 and p_min_similarity between -1 and 1 and score.similarity>=p_min_similarity
    order by score.similarity desc,s.source_type,case when webinar.days>=0 then 0 when webinar.days<0 then 1 else 2 end,
        abs(webinar.days),s.source_id limit least(greatest(p_limit,0),100);
$$;

notify pgrst,'reload schema';

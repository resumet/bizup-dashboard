-- Only fields displayed in the course information editor form the searchable
-- curriculum. Legacy rows can be incomplete or contain opaque storage metadata.
create function search_private.curriculum_search_text(p_description text,p_sessions jsonb,p_gifts jsonb) returns text
language sql immutable parallel safe set search_path='' as $$
  with items as (
    select 1 section,pos,item,array['number','format','date','time','title','details'] fields
      from jsonb_array_elements(case when jsonb_typeof(p_sessions)='array' then p_sessions else '[]' end) with ordinality v(item,pos)
    union all select 2,pos,item,array['name','format','valueWon']
      from jsonb_array_elements(case when jsonb_typeof(p_gifts)='array' then p_gifts else '[]' end) with ordinality v(item,pos)
  ), lines as (
    select 0 section,0::bigint pos,search_private.plain(p_description) line
    union all select section,pos,string_agg(search_private.plain(item->>field),' ' order by seq)
      from items cross join lateral unnest(fields) with ordinality f(field,seq)
      where jsonb_typeof(item->field) in ('string','number')
        and not (section=1 and field='time' and item->'timeUndecided' is not distinct from 'true'::jsonb)
      group by section,pos
  )
  select btrim(regexp_replace(coalesce(string_agg(line,' ' order by section,pos),''),'[[:space:]]+',' ','g')) from lines;
$$;
revoke all on function search_private.curriculum_search_text(text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function search_private.curriculum_search_text(text,jsonb,jsonb) to service_role;

alter table search_private.semantic_sources drop constraint semantic_sources_kind_check,
  add constraint semantic_sources_kind_check check(kind in ('course','event','note','guide','document','intake','link','course_info'));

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
    where p.body<>'';

create trigger semantic_course_info_changed after insert or delete or update of
  id,workspace_id,name,instructor_name,instructor_nickname,course_differentiation,paid_course_sessions,paid_course_gifts
  on public.courses for each row execute function search_private.sync_semantic_source('course_info');
insert into search_private.semantic_sources(kind,source_id,workspace_id)
  select kind,source_id,workspace_id from search_private.semantic_origin_inputs where kind='course_info';

create or replace function search_private.visible_semantic_sources(p_user uuid,p_workspace uuid,p_types text[])
returns table(generation uuid,source_type text,source_id text,title text,snippet text,url text)
language sql stable security invoker set search_path='' as $$
  with allowed as materialized (
    select s.* from search_private.semantic_sources s
    where s.workspace_id=p_workspace and exists(select from public.workspace_members m
      where m.workspace_id=p_workspace and m.user_id=p_user and m.role::text in ('user','viewer','operator','admin','super_admin'))
      and (p_types is null or (case s.kind when 'course' then 'course' when 'event' then 'schedule' when 'intake' then 'teacher' when 'link' then 'link' when 'course_info' then 'course_info' else 'document' end)=any(p_types))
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
    from allowed s join public.courses c on s.kind='course_info' and c.id=s.source_id and c.workspace_id=s.workspace_id;
$$;

create or replace function public.claim_search_source_v2(p_workspace uuid,p_model text,p_dimensions int)
returns table(generation uuid,token uuid,body text,identifiers text[],format text,title text)
language sql volatile security invoker set search_path='' as $$
  select c.generation,c.token,i.body,i.identifiers,i.format,i.title
  from search_private.claim_semantic_generation(p_workspace,p_model,p_dimensions,array['course','event','note','guide','document','intake','link','course_info']) c
  cross join lateral search_private.semantic_input(c.generation) i;
$$;

create or replace function public.match_search(p_user uuid,p_workspace uuid,p_model text,p_dimensions int,
  p_vector extensions.vector,p_types text[],p_limit int,p_min_similarity float8)
returns table(source_type text,source_id text,title text,snippet text,url text,similarity float8)
language sql stable security invoker set search_path='' as $$
  select s.source_type,s.source_id,s.title,s.snippet,s.url,score.similarity
    from search_private.visible_semantic_sources(p_user,p_workspace,p_types) s
    left join public.courses course on s.source_type in ('link','course_info') and course.workspace_id=p_workspace
      and course.id=case when s.source_type='link' then split_part(s.source_id,':',1)::uuid
        when s.source_type='course_info' and s.source_id like 'info:%' then split_part(s.source_id,':',2)::uuid end
    cross join lateral (select (course.free_webinar_at at time zone 'Asia/Seoul')::date-(now() at time zone 'Asia/Seoul')::date days) webinar
    cross join lateral (select max(case when v.dimensions=p_dimensions and extensions.vector_dims(p_vector)=p_dimensions
      and extensions.vector_norm(p_vector)>0 then 1-(v.embedding operator(extensions.<=>) p_vector) end) similarity
      from search_private.semantic_vectors v where v.generation=s.generation and v.model=p_model and v.dimensions=p_dimensions) score
    where p_limit between 1 and 100 and p_min_similarity between -1 and 1 and score.similarity>=p_min_similarity
    order by score.similarity desc,s.source_type,case when webinar.days>=0 then 0 when webinar.days<0 then 1 else 2 end,
        abs(webinar.days),s.source_id limit least(greatest(p_limit,0),100);
$$;

create or replace function public.search_dashboard_keywords(p_user uuid, p_workspace uuid, p_query text, p_types text[] default null, p_limit integer default 20
) returns table(source_type text, source_id text, title text, snippet text, url text, score integer)
language plpgsql stable security invoker set search_path = '' set plan_cache_mode = 'force_custom_plan' as $$
begin
  return query
with member as materialized (
  select m.workspace_id from public.workspace_members m where m.workspace_id=p_workspace and m.user_id=p_user
    and m.role::text in ('user','viewer','operator','admin','super_admin')
    and length(btrim(p_query)) between 1 and 150
), terms as not materialized (
  select case when p_query ~ '^[0-9]{4}-[0-9]{2}(-[0-9]{2})?$' then p_query
    when p_query ~ '^[0-9]{1,3}(,[0-9]{3})+$' then replace(p_query,',','')
    when p_query ~ '^[+0-9(). -]+$' and p_query ~ '[0-9]' then regexp_replace(p_query,'[^0-9]','','g')
    else search_private.compact(p_query) end as q
), courses as materialized (
  select c.* from public.courses c join member m using(workspace_id)
), participants as materialized (
  select (person->>'user_id')::uuid as id,person->>'name' as name
  from member m cross join lateral jsonb_array_elements(public.personnel_directory(m.workspace_id)) person
), live(t,id,heading,detail,path,body,webinar) as (
  select 'course',c.id::text,c.name,concat_ws(' · ',c.instructor_name,nullif(c.cohort,'')||'기'),
    '/services/course-operations/'||c.id,concat_ws(' ',c.instructor_name,c.instructor_nickname,c.name,c.cohort,
      c.course_differentiation,(c.free_webinar_at at time zone 'Asia/Seoul')::date),c.free_webinar_at
  from courses c
  union all
  select 'schedule','webinar:'||c.id,c.name||' 웨비나',to_char(c.free_webinar_at at time zone 'Asia/Seoul','YYYY-MM-DD HH24:MI'),
    '/calendar?date='||to_char(c.free_webinar_at at time zone 'Asia/Seoul','YYYY-MM-DD'),
    concat_ws(' ',c.instructor_name,c.name,'웨비나',(c.free_webinar_at at time zone 'Asia/Seoul')::date),c.free_webinar_at
  from courses c where c.free_webinar_at is not null and c.status not in ('on_hold','canceled')
  union all
  select 'schedule',e.id::text,e.title,concat_ws(' · ',e.event_date,t.name),'/calendar?date='||e.event_date,
    concat_ws(' ',e.title,t.name,e.notes,e.event_date,e.location_text,c.instructor_name,c.name,
      (select string_agg(p.name,' ') from participants p where p.id=any(e.participant_ids))),null
  from public.shared_calendar_events e join member m using(workspace_id)
    join public.shared_calendar_meeting_types t on t.id=e.meeting_type_id left join courses c on c.id=e.course_id
  union all
  select 'teacher',g.course_id,coalesce(nullif(p.name,''),g.name),g.labels,
    '/services/instructors/'||g.course_id,concat_ws(' ',g.name,g.labels,g.alias,p.name,contact.names,coalesce(p.email,contact.email),regexp_replace(coalesce(p.phone,contact.phone),'[^0-9]','','g')),null
  from (select lower(regexp_replace(trim(normalize(c.instructor_name,NFKC)),'[[:space:]]+',' ','g')) key,
      min(c.instructor_name) name,min(c.id::text) course_id,array_agg(c.id) ids,string_agg(distinct c.name,' · ') labels,
      string_agg(distinct c.instructor_nickname,' ') alias
    from courses c where c.instructor_name<>'' and c.status<>'canceled' and (c.status='completed' or
      (coalesce(c.free_webinar_at,c.starts_at) at time zone 'Asia/Seoul')::date <= (now() at time zone 'Asia/Seoul')::date or
      (coalesce(c.free_webinar_at,c.starts_at) is null and c.status in ('ongoing','encore')))
    group by 1) g left join public.instructor_directory_profiles p on p.workspace_id=p_workspace and p.instructor_key=g.key
  left join lateral (
    select string_agg(distinct i.answers->>'realName',' ') names,
      (array_agg(nullif(i.answers->>'email','') order by i.updated_at desc,i.id) filter (where nullif(i.answers->>'email','') is not null))[1] email,
      (array_agg(nullif(i.answers->>'phone','') order by i.updated_at desc,i.id) filter (where nullif(i.answers->>'phone','') is not null))[1] phone
    from public.instructor_intakes i where i.workspace_id=p_workspace and i.course_id=any(g.ids)
  ) contact on true
  union all
  select 'link',c.id||':'||l.col,c.name||' · '||l.label,c.instructor_name,
    '/services/course-operations/'||c.id||'#'||l.anchor,concat_ws(' ',c.instructor_name,c.name,l.label,l.aliases),c.free_webinar_at
  from courses c cross join lateral search_private.course_link_fields(c::public.courses) l
  where (p_types is null or 'link'=any(p_types)) and l.registered
  union all
  select 'course_info','option:'||o.id,c.name||' · '||o.name, to_char(o.sale_price,'FM999,999,999,999,990')||'원',
    '/services/course-operations/'||c.id||'/information',concat_ws(' ',o.name,c.name,c.instructor_name,o.list_price,o.sale_price),c.free_webinar_at
  from public.course_options o join courses c on c.id=o.course_id
  union all
  select 'course_info','info:'||c.id,c.name||' · 강의 정보',c.instructor_name,
    '/services/course-operations/'||c.id||'/information',concat_ws(' ',c.name,c.instructor_name,search_private.curriculum_search_text(c.course_differentiation,c.paid_course_sessions,c.paid_course_gifts),'커리큘럼 운영 정보'),c.free_webinar_at from courses c
  union all
  select 'course_info','appearance:'||a.id,a.channel_name,c.name,'/services/youtube-management/'||c.id,
    concat_ws(' ',a.channel_name,c.name,c.instructor_name,'유튜브 출연',a.request_status),null
  from public.course_youtube_appearances a join courses c on c.id=a.course_id
  union all
  select 'course_info','cost:'||e.id,e.name,c.name,'/services/course-operations/students-settlements/'||c.id||'?tab=costs',
    concat_ws(' ',c.name,c.instructor_name,e.name,e.category_code,e.gross_amount,e.paid_date),null
  from public.course_costs e join courses c on c.id=e.course_id
  union all
  select 'document','contract:'||d.id,d.title,d.instructor_name,'/services/contracts/'||d.id,
    concat_ws(' ',d.title,d.instructor_name,d.lecture_name,d.template_name),null
  from public.instructor_contracts d join member m using(workspace_id)
), matches(t,id,heading,detail,path,webinar,priority) as (
  select l.t,l.id,l.heading,l.detail,l.path,l.webinar,
    case when lower(btrim(l.heading))=lower(btrim(p_query)) then 110 when search_private.compact(l.heading)=q then 105
      when strpos(search_private.compact(l.heading),q)>0 then 85 else 65 end
  from live l cross join terms
  where (p_types is null or l.t=any(p_types)) and (
    strpos(search_private.compact(l.body),q)>0 or strpos(search_private.compact(l.heading),q)>0 or
    (l.t='course' and not exists(select from regexp_split_to_table(lower(btrim(p_query)),'[[:space:]]+') term
      where strpos(search_private.compact(l.body),search_private.compact(term))=0)))
  union all
  select 'student','enrollment:'||e.id,label.heading,
    concat_ws(' · ',j.name,
      case when j.is_order_roster and (e.normalized_values->'partialRefunded'='true'::jsonb or e.normalized_values->>'refundSource'='partial_refund') then '부분환불자'
        when jsonb_typeof(e.normalized_values->'refundedAt')='string' and e.normalized_values->>'refundedAt'<>'' then '환불자'
        when j.is_order_roster then '결제자' end,
      case when nullif(btrim(e.normalized_values->>'customerName'),'') <> label.heading
        then '주문자 '||btrim(e.normalized_values->>'customerName') end),
    (case when j.is_order_roster and j.course_id is not null then '/services/course-operations/students-settlements/'||j.course_id||'?tab=paid-students'
      else '/services/course-roster/'||j.id end)||'#enrollment-'||e.id,null,
    case when lower(btrim(label.heading))=lower(btrim(p_query)) then 110 when search_private.compact(label.heading)=q then 105
      when strpos(search_private.compact(label.heading),q)>0 then 85 else 65 end
  from terms cross join member m join public.course_jobs j on j.workspace_id=m.workspace_id
  join public.job_enrollments e on e.job_id=j.id and e.version=j.latest_version
  join search_private.enrollment_terms et on et.enrollment_id=e.id
  cross join lateral (select coalesce(case when search_private.uses_refund_snapshot(e.normalized_values) then nullif(btrim(e.normalized_values->>'refundStudentName'),'') end,nullif(e.normalized_values->>'studentName',''),nullif(e.normalized_values->>'customerName',''),'수강생') heading) label
  where (p_types is null or 'student'=any(p_types)) and (case when char_length(q)<3 then strpos(et.keywords,q)>0
      else et.keywords like search_private.like_fragment(q) end)
    and (j.is_order_roster is not true or j.course_id is null or exists(select from courses c where c.id=j.course_id))
  union all
  select case when k.kind='free' then 'student' else 'document' end,k.kind||':'||k.parent_id||':'||k.item,k.title,
    case k.kind when 'free' then '무료 수강생 · '||c.name when 'note' then '업무 노트' when 'guide' then '안내 페이지' else '강의 문서' end,
    case k.kind when 'free' then '/services/course-operations/'||k.parent_id||'/free-students'
      when 'note' then '/services/tools/notes/'||k.parent_id when 'guide' then '/services/guide-pages/'||k.parent_id
      else '/services/instagram-management/documents/'||k.parent_id end,null,
    case when lower(k.title)=lower(btrim(p_query)) then 110 when search_private.compact(k.title)=q then 105
      when strpos(search_private.compact(k.title),q)>0 then 85 else 65 end
  from search_private.chunks k join member m using(workspace_id) cross join terms
    left join courses c on k.kind='free' and c.id=k.parent_id
  where (p_types is null or p_types && array['student','document']::text[])
    and (case when char_length(q)<3 then strpos(k.keywords,q)>0
      else k.keywords like search_private.like_fragment(q) end) and
    (p_types is null or (case when k.kind='free' then 'student' else 'document' end)=any(p_types))
    and k.kind in ('free','guide','note','document')
    and case k.kind when 'free' then c.id is not null
      when 'guide' then public.personnel_access(p_workspace,p_user)
        and exists(select from public.workspace_guide_pages d where d.workspace_id=p_workspace and d.id=k.parent_id)
      when 'note' then exists(select from public.workspace_notes d where d.workspace_id=p_workspace and d.id=k.parent_id)
      when 'document' then exists(select from public.course_documents d where d.workspace_id=p_workspace and d.id=k.parent_id and d.deleted_at is null)
      else false end
), distinct_hits as (
  select distinct on (t,id) * from matches order by t,id,priority desc
), dated as (
  select *, (webinar at time zone 'Asia/Seoul')::date - (now() at time zone 'Asia/Seoul')::date as days from distinct_hits
)
select t,id,heading,detail,path,priority from dated
order by priority desc,case when days>=0 then 0 when days<0 then 1 else 2 end,abs(days),heading,id
limit greatest(0,least(p_limit,100));
end;
$$;

notify pgrst,'reload schema';

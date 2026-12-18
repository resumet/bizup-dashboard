-- Compare complete identities, including a separately entered nickname or a parenthesized stage name.
create function search_private.instructor_identity_matches(needle text,names text[]) returns boolean
language sql immutable parallel safe security invoker set search_path='' as $$
  select needle<>'' and exists(
    select from unnest(names) raw(name)
    cross join lateral (select search_private.compact(raw.name) normalized) n
    where n.normalized=needle or (strpos(n.normalized,'(')>0 and
      (split_part(n.normalized,'(',1)=needle or strpos(n.normalized,'('||needle||')')>0))
  );
$$;
revoke all on function search_private.instructor_identity_matches(text,text[]) from public,anon,authenticated;
grant execute on function search_private.instructor_identity_matches(text,text[]) to service_role;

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
    '/services/course-operations/'||c.id||'/information',concat_ws(' ',c.name,c.instructor_name,coalesce((select d.body from search_private.course_curriculum_keywords d where d.course_id=c.id),
      search_private.curriculum_search_text(c.course_differentiation,c.paid_course_sessions,c.paid_course_gifts)),'커리큘럼 운영 정보'),c.free_webinar_at from courses c
  union all
  select 'course_info','appearance:'||a.id,a.channel_name,c.name,'/services/youtube-management/'||c.id,
    concat_ws(' ',a.channel_name,c.name,c.instructor_name,'유튜브 출연',a.request_status),null
  from public.course_youtube_appearances a join courses c on c.id=a.course_id
  union all
  select 'course_info','cost:'||e.id,e.name,c.name,'/services/course-operations/students-settlements/'||c.id||'?tab=costs',
    concat_ws(' ',c.name,c.instructor_name,e.name,e.category_code,e.gross_amount,e.paid_date),null
  from public.course_costs e join courses c on c.id=e.course_id
), ranked_live(t,id,heading,detail,path,body,webinar,identity_match) as (
  select l.*,false from live l
  union all
  select 'teacher',g.course_id,coalesce(nullif(p.name,''),g.name),g.labels,
    '/services/instructors/'||g.course_id,concat_ws(' ',g.name,g.labels,g.alias,p.name,contact.names,coalesce(p.email,contact.email),regexp_replace(coalesce(p.phone,contact.phone),'[^0-9]','','g')),null,
    search_private.instructor_identity_matches(terms.q,array[g.name,p.name] || g.nicknames || contact.real_names || contact.nicknames)
  from (select lower(regexp_replace(trim(normalize(c.instructor_name,NFKC)),'[[:space:]]+',' ','g')) key,
      min(c.instructor_name) name,min(c.id::text) course_id,array_agg(c.id) ids,string_agg(distinct c.name,' · ') labels,
      string_agg(distinct c.instructor_nickname,' ') alias,array_agg(distinct c.instructor_nickname) nicknames
    from courses c where c.instructor_name<>'' and c.status<>'canceled' and (c.status='completed' or
      (coalesce(c.free_webinar_at,c.starts_at) at time zone 'Asia/Seoul')::date <= (now() at time zone 'Asia/Seoul')::date or
      (coalesce(c.free_webinar_at,c.starts_at) is null and c.status in ('ongoing','encore')))
    group by 1) g left join public.instructor_directory_profiles p on p.workspace_id=p_workspace and p.instructor_key=g.key
  left join lateral (
    select string_agg(distinct i.answers->>'realName',' ') names,
      array_agg(distinct i.answers->>'realName') real_names,array_agg(distinct i.answers->>'nickname') nicknames,
      (array_agg(nullif(i.answers->>'email','') order by i.updated_at desc,i.id) filter (where nullif(i.answers->>'email','') is not null))[1] email,
      (array_agg(nullif(i.answers->>'phone','') order by i.updated_at desc,i.id) filter (where nullif(i.answers->>'phone','') is not null))[1] phone
    from public.instructor_intakes i where i.workspace_id=p_workspace and i.course_id=any(g.ids)
  ) contact on true cross join terms
  where p_types is null or 'teacher'=any(p_types)
), matches(t,id,heading,detail,path,webinar,priority) as (
  select l.t,l.id,l.heading,l.detail,l.path,l.webinar,
    case when lower(btrim(l.heading))=lower(btrim(p_query)) then 110 when search_private.compact(l.heading)=q then 105
      when l.identity_match then 104 when strpos(search_private.compact(l.heading),q)>0 then 85 else 65 end
  from ranked_live l cross join terms
  where (p_types is null or l.t=any(p_types)) and (
    l.identity_match or strpos(search_private.compact(l.body),q)>0 or strpos(search_private.compact(l.heading),q)>0 or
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
    case k.kind when 'free' then '무료 수강생 · '||c.name else '업무 노트' end,
    case k.kind when 'free' then search_private.free_applicant_url(k.parent_id,k.item,f.search_revision)
      else '/services/tools/notes/'||k.parent_id end,null,
    case when lower(k.title)=lower(btrim(p_query)) then 110 when search_private.compact(k.title)=q then 105
      when strpos(search_private.compact(k.title),q)>0 then 85 else 65 end
  from search_private.chunks k join member m using(workspace_id) cross join terms
    left join courses c on k.kind='free' and c.id=k.parent_id
    left join public.course_free_students f on k.kind='free' and f.course_id=c.id
  where (p_types is null or p_types && array['student','document']::text[])
    and (case when char_length(q)<3 then strpos(k.keywords,q)>0
      else k.keywords like search_private.like_fragment(q) end) and
    (p_types is null or (case when k.kind='free' then 'student' else 'document' end)=any(p_types))
    and k.kind in ('free','note')
    and case k.kind when 'free' then f.course_id is not null
      when 'note' then exists(select from public.workspace_notes d where d.workspace_id=p_workspace and d.id=k.parent_id)
      else false end
  union all
  select 'contact','contact:'||h.id,h.heading,h.detail,'/services/address-books/'||h.book_id||'?contact='||h.id,null,h.priority
    from member m cross join terms cross join lateral search_private.contact_hits(m.workspace_id,q,p_limit) h
    where p_types is null or 'contact'=any(p_types)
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

create or replace function search_private.operational_hits(ws uuid, query text, types text[], max_hits integer)
returns table(source_type text, source_id text, title text, snippet text, url text, score integer)
language plpgsql stable security invoker set search_path = '' set plan_cache_mode = 'force_custom_plan' as $$
begin
  return query
  with q as (
    select case when query ~ '^[0-9]{1,3}(,[0-9]{3})+원?$' then regexp_replace(query,'[^0-9]','','g')
      else search_private.compact(query) end term
  ), operations(t,id,heading,detail,path,keywords) as (
    select 'schedule','draft:'||d.id,d.topic,
      concat_ws(' · ','예비 강의',nullif(d.instructor_name,''),d.scheduled_date),
      '/services/course-schedule-planner?draft='||d.id,
      search_private.compact(search_private.plain(concat_ws(' ','예비 강의',d.topic,d.instructor_name,d.memo,d.scheduled_date)))
    from public.course_schedule_drafts d where d.workspace_id=ws and (types is null or 'schedule'=any(types))
    union all
    select 'course_info','wbs:'||w.course_id||':'||(case when a->>'id' ~ '^[A-Za-z0-9_-]{1,120}$' then a->>'id' else '#'||n end),a->>'title',
      concat_ws(' · ',c.name,nullif(a->>'owner',''),nullif(a->>'dueDate','')),
      '/services/course-wbs?courseId='||c.id||(case when a->>'id' ~ '^[A-Za-z0-9_-]{1,120}$' then '&task='||(a->>'id') else '' end),
      search_private.compact(search_private.plain(concat_ws(' ','WBS',a->>'title',a->>'owner',a->>'stakeholders',
        a->>'description',a->>'startDate',a->>'dueDate',c.name,c.instructor_name)))
    from public.course_wbs w join public.courses c on c.id=w.course_id and c.workspace_id=w.workspace_id
      cross join lateral jsonb_array_elements(w.items) with ordinality x(a,n)
    where w.workspace_id=ws and nullif(a->>'title','') is not null and (types is null or 'course_info'=any(types))
    union all
    select 'document','trip:'||t.id,k.title,concat_ws(' · ','출장보고서',t.author_name),
      '/services/business-trip-reports/'||t.id,k.keywords
    from search_private.chunks k join public.business_trip_reports t on t.id=k.parent_id and t.workspace_id=ws
    where k.workspace_id=ws and k.kind='trip' and (types is null or 'document'=any(types))
    union all
    select 'document','phrase:'||p.id,search_private.plain(p.title),'공통문구',
      '/services/tools/links/phrases/'||p.id,
      search_private.compact(search_private.plain('공통문구 '||p.title||' '||p.body))
    from public.course_phrase_templates p where p.workspace_id=ws and (types is null or 'document'=any(types))
    union all
    select 'course_info','youtube-channel:'||y.channel_id,y.channel->>'name',
      concat_ws(' · ','유튜브 채널',nullif(y.alias,'')),
      '/services/youtube-channels?channel='||y.channel_id,
      search_private.compact(search_private.plain(concat_ws(' ','유튜브 채널',y.channel->>'name',y.alias)))
    from public.youtube_analyzed_channels y
    where y.workspace_id=ws and not y.excluded_from_updates and y.channel_id ~ '^[A-Za-z0-9_-]{1,128}$'
      and nullif(btrim(y.channel->>'name'),'') is not null and (types is null or 'course_info'=any(types))
    union all
    select 'course_info','live-video:'||v.id,v.name,concat_ws(' · ','라이브 영상',c.name),
      '/services/youtube-management/'||c.id||'#live-video-'||v.id,
      search_private.compact(search_private.plain(concat_ws(' ','라이브 영상',v.name,v.note,c.name,c.instructor_name)))
    from public.course_live_videos v join public.courses c on c.id=v.course_id
    where c.workspace_id=ws and nullif(btrim(v.name),'') is not null and (types is null or 'course_info'=any(types))
    union all
    select 'course_info','appearance-video:'||a.id,v.data->>'title',
      concat_ws(' · ','출연 영상',a.channel_name,c.name),
      '/services/youtube-management/'||c.id||'#appearance-'||a.id,
      search_private.compact(search_private.plain(v.data->>'title'))
    from public.course_youtube_appearances a join public.courses c on c.id=a.course_id
      join public.youtube_channel_videos v on v.workspace_id=c.workspace_id
        and v.video_id=substring(a.video_url from
          '^https?://(?:(?:www\.|m\.)?youtube\.com/(?:watch\?(?:[^#[:space:]]*&)?v=|(?:live|shorts|embed)/)|(?:www\.)?youtu\.be/)([A-Za-z0-9_-]{11})(?:$|[?&#/])')
      join public.youtube_analyzed_channels y on y.workspace_id=v.workspace_id and y.channel_id=v.channel_id
    where c.workspace_id=ws and not y.excluded_from_updates and nullif(btrim(v.data->>'title'),'') is not null
      and (types is null or 'course_info'=any(types))
  ), ranked_operations(t,id,heading,detail,path,keywords,identity_match) as (
    select o.*,false from operations o
    union all
    select 'teacher','intake:'||i.id,search_private.plain(i.title),
      concat_ws(' · ','강사 정보 입력서',nullif(c.name,'')),
      '/services/instructor-intakes/'||i.id,
      search_private.compact(search_private.plain(concat_ws(' ','강사 정보 입력서 프로필',i.title,
        i.answers->>'realName',i.answers->>'nickname',i.answers->>'phone',regexp_replace(i.answers->>'phone','[^0-9]','','g'),
        i.answers->>'email',c.name,c.instructor_name,c.instructor_nickname,search_private.intake_profile_text(i.answers)))),
      search_private.instructor_identity_matches(q.term,array[i.answers->>'realName',i.answers->>'nickname',c.instructor_name,c.instructor_nickname])
    from public.instructor_intakes i left join public.courses c on c.id=i.course_id and c.workspace_id=i.workspace_id
    cross join q where i.workspace_id=ws and (types is null or 'teacher'=any(types))
  ), hits as (
    select t,id,heading,detail,path,case when lower(btrim(heading))=lower(btrim(query)) then 110
      when search_private.compact(heading)=term then 105 when identity_match then 104 when strpos(search_private.compact(heading),term)>0 then 85 else 65 end priority
    from ranked_operations cross join q where term<>'' and (identity_match or case when char_length(term)<3 then strpos(keywords,term)>0
      else keywords like search_private.like_fragment(term) end)
  )
  select distinct t,id,heading,detail,path,priority from hits order by priority desc,heading,id limit max_hits;
end;
$$;

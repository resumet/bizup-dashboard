-- Keep contact search attached to live rows and to the book's current workspace.
-- The trigram index covers longer queries. One/two-character names need a
-- separate index because an unanchored LIKE has no complete trigram.
create function search_private.contact_terms(contact_name text,email text,phone text) returns text
language sql immutable parallel safe
return search_private.compact(contact_name)||chr(10)||search_private.compact(email)||chr(10)||regexp_replace(coalesce(phone,''),'[^0-9]','','g');
create function search_private.short_contact_name_terms(contact_name text) returns text[]
language sql immutable parallel safe
return array(select distinct substr(n,pos,k) from (select search_private.compact(contact_name) n) normalized
    cross join lateral generate_series(1,length(n)) pos cross join (values (1),(2)) lens(k)
    where pos+k-1<=length(n));

-- PostgreSQL evaluates expression indexes as the writer. Pre-bind the pure
-- normalizers above; grant no access to the private schema or its data.
grant execute on function search_private.embedding_name_key(text),search_private.compact(text),
  search_private.contact_terms(text,text,text),search_private.short_contact_name_terms(text) to authenticated,service_role;

create index search_address_contact_terms on public.address_book_contacts using gin
  (search_private.contact_terms(name,email,normalized_phone) extensions.gin_trgm_ops);
create index search_address_contact_short_names on public.address_book_contacts using gin
  (search_private.short_contact_name_terms(name));
create index search_address_contact_mask_prefix on public.address_book_contacts
  (left(search_private.embedding_name_key(name),2),address_book_id);

create function search_private.contact_hits(ws uuid,q text,max_hits int)
returns table(id uuid,book_id uuid,heading text,detail text,priority int)
language plpgsql stable security invoker set search_path='' set plan_cache_mode='force_custom_plan' as $$
begin
  return query select c.id,b.id,coalesce(nullif(btrim(c.name),''),'이름 미등록 연락처'),b.name,
    case when q=search_private.compact(c.name) or q=search_private.compact(c.email)
      or q=regexp_replace(c.normalized_phone,'[^0-9]','','g') then 100 else 64 end as priority
  from public.address_book_contacts c join public.address_books b on b.id=c.address_book_id
  where b.workspace_id=ws and length(q) between 1 and 150 and
    case when length(q)<3 then search_private.short_contact_name_terms(c.name) @> array[q]
      else search_private.contact_terms(c.name,c.email,c.normalized_phone) like search_private.like_fragment(q) end
  order by 5 desc,c.name nulls last,b.name,c.id limit greatest(0,least(max_hits,100));
end;
$$;
revoke all on function search_private.contact_hits(uuid,text,int) from public,anon,authenticated;
grant execute on function search_private.contact_hits(uuid,text,int) to service_role;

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

create or replace function public.search_embedding_mask_names(p_workspace uuid, p_text text)
returns text[] language sql stable security invoker set search_path='' as $$
  with input as materialized (
    select search_private.embedding_name_key(p_text) needle
  ), prefixes(prefix) as (
    -- A matching name's first one or two normalized characters must occur
    -- consecutively in the normalized query. Include empty normalized names.
    select ''::text
    union
    select substr(i.needle,pos,n)
    from input i cross join lateral generate_series(1,char_length(i.needle)) pos
      cross join (values(1),(2)) lengths(n)
  ), names(name) as (
    select n from public.courses c cross join lateral unnest(array[c.instructor_name,c.instructor_nickname]) n
      where c.workspace_id=p_workspace
    union all select n from public.instructor_directory_profiles p
      cross join lateral unnest(array[p.name,p.instructor_key]) n where p.workspace_id=p_workspace
    union all select n from public.instructor_intakes i cross join lateral unnest(search_private.intake_profile_names(i.answers)) n
      where i.workspace_id=p_workspace
    union all select person->>'name' from jsonb_array_elements(public.personnel_directory(p_workspace)) person
    union all select c.name from public.address_book_contacts c join public.address_books b on b.id=c.address_book_id
      where b.workspace_id=p_workspace and p_text is null
    union all select c.name from public.address_book_contacts c join public.address_books b on b.id=c.address_book_id
      where b.workspace_id=p_workspace and p_text is not null
        and left(search_private.embedding_name_key(c.name),2)=any(array(select prefix from prefixes))
    union all select k.title from search_private.chunks k
      where p_text is null and k.workspace_id=p_workspace and k.kind='free'
    union all select k.title from search_private.chunks k
      where p_text is not null and k.workspace_id=p_workspace and k.kind='free'
        and left(search_private.embedding_name_key(k.title),2) = any(array(select prefix from prefixes))
    union all select n from public.course_jobs j join public.job_enrollments e on e.job_id=j.id and e.version=j.latest_version
      cross join lateral unnest(array[e.normalized_values->>'customerName',e.normalized_values->>'studentName',
        case when search_private.uses_refund_snapshot(e.normalized_values) then e.normalized_values->>'refundStudentName' end]) n
      where j.workspace_id=p_workspace
  ), distinct_names as materialized (
    select distinct btrim(name) name from names where nullif(btrim(name),'') is not null
  )
  select coalesce(array_agg(name order by name),'{}'::text[]) from distinct_names
  where p_text is null or strpos((select needle from input),search_private.embedding_name_key(name))>0;
$$;

notify pgrst,'reload schema';

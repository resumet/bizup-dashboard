-- Keep normalized roster terms private. The query still joins each match to
-- the current source, current job version and verified workspace membership.
create table search_private.enrollment_terms (
  enrollment_id uuid primary key references public.job_enrollments(id) on update cascade on delete cascade,
  keywords text not null
);
alter table search_private.enrollment_terms enable row level security;
revoke all on search_private.enrollment_terms from public, anon, authenticated;
grant select on search_private.enrollment_terms to service_role;
create index enrollment_terms_trgm on search_private.enrollment_terms using gin(keywords extensions.gin_trgm_ops);

create function search_private.enrollment_keywords(v jsonb, phone text) returns text
language sql immutable parallel safe set search_path='' as $$
  select search_private.compact(regexp_replace(concat_ws(' ',v->>'studentName',v->>'customerName',v->>'email',
    regexp_replace(phone,'[^0-9]','','g'),regexp_replace(v->>'studentPhone','[^0-9]','','g')),'(https?://|www\.)[^[:space:]"<>]+','','gi'))
    || case when coalesce(nullif(v->>'studentName',''),nullif(v->>'customerName','')) is null then chr(31)||'수강생' else '' end;
$$;

create function search_private.update_enrollment_terms() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into search_private.enrollment_terms as t(enrollment_id,keywords)
  values(new.id,search_private.enrollment_keywords(new.normalized_values,new.normalized_phone))
  on conflict(enrollment_id) do update set keywords=excluded.keywords where t.keywords is distinct from excluded.keywords;
  return null;
end;
$$;
revoke all on function search_private.enrollment_keywords(jsonb,text), search_private.update_enrollment_terms() from public,anon,authenticated;
create trigger search_enrollment_insert after insert on public.job_enrollments for each row execute function search_private.update_enrollment_terms();
create trigger search_enrollment_update after update of normalized_values,normalized_phone on public.job_enrollments
  for each row when (old.normalized_values is distinct from new.normalized_values or old.normalized_phone is distinct from new.normalized_phone)
  execute function search_private.update_enrollment_terms();

create function search_private.reconcile_enrollment_terms() returns void
language sql volatile security definer set search_path='' as $$
  insert into search_private.enrollment_terms as t(enrollment_id,keywords)
  select e.id,search_private.enrollment_keywords(e.normalized_values,e.normalized_phone)
  from (select id,normalized_values,normalized_phone from public.job_enrollments order by id for share skip locked) e
  on conflict(enrollment_id) do update set keywords=excluded.keywords where t.keywords is distinct from excluded.keywords;
$$;
revoke all on function search_private.reconcile_enrollment_terms() from public,anon,authenticated;
select search_private.reconcile_enrollment_terms();

create or replace function search_private.reconcile() returns void
language plpgsql security definer set search_path = '' as $$
declare src record; r record; good boolean;
begin
  perform search_private.reconcile_enrollment_terms();
  for src in select * from (values
    ('free','course_free_students','course_id'),('document','course_documents','id'),
    ('guide','workspace_guide_pages','id'),('note','workspace_notes','id'),
    ('contract','instructor_contracts','id'),('trip','business_trip_reports','id')
  ) sources(kind,tbl,col) loop
    for r in execute format('select %I id from public.%I order by 1 for share skip locked',src.col,src.tbl) loop
      with expected as materialized (select * from search_private.source_chunks(src.kind,r.id)),
        actual as materialized (select * from search_private.chunks where kind=src.kind and parent_id=r.id)
      select not exists((select * from expected except select * from actual)
                union all (select * from actual except select * from expected)) into good;
      if not good then perform search_private.refresh_source(src.kind,r.id); end if;
    end loop;
    execute format('delete from search_private.chunks k where kind=$1 and not exists
      (select from public.%I s where s.%I=k.parent_id)',src.tbl,src.col) using src.kind;
  end loop;
end;
$$;

create or replace function public.search_dashboard_keywords(
  p_user uuid, p_workspace uuid, p_query text, p_types text[] default null, p_limit integer default 20
) returns table(source_type text, source_id text, title text, snippet text, url text, score integer)
language sql stable security invoker set search_path = '' as $$
with member as materialized (
  select m.workspace_id from public.workspace_members m where m.workspace_id=p_workspace and m.user_id=p_user
    and m.role::text in ('user','viewer','operator','admin','super_admin')
    and length(btrim(p_query)) between 1 and 150
), terms as (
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
    '/services/course-operations/'||c.id||'#course-links',concat_ws(' ',c.instructor_name,c.name,l.label,l.alias),c.free_webinar_at
  from courses c cross join lateral (values
    ('free_kakao_room_1_link','무료 단톡방 링크','무료단톡방',c.free_kakao_room_1_link),
    ('free_kakao_room_2_link','무료 단톡방2 링크','무료단톡방2',c.free_kakao_room_2_link),
    ('basic_payment_page_link','결제 링크','결제 주소',c.basic_payment_page_link),
    ('payment_link','결제 단축링크','결제 짧은 주소',c.payment_link),
    ('landing_page_link','기본 랜딩페이지','랜딩 링크 신청 링크',c.landing_page_link),
    ('communication_room_link','소통방 링크','소통방',c.communication_room_link),
    ('course_viewing_link','라이브 링크','웨비나 링크 시청 링크',c.course_viewing_link),
    ('webinar_youtube_live_url','유튜브 라이브','웨비나 링크 유튜브 링크',c.webinar_youtube_live_url),
    ('free_gift_link','사후 세일즈 링크','선물받기',c.free_gift_link),
    ('pre_question_form_link','사전 질문 폼','사전 질문 링크',c.pre_question_form_link),
    ('inquiry_link','플친 문의 링크','문의하기',c.inquiry_link),
    ('course_canva_link','교안 링크','캔바 링크',c.course_canva_link),
    ('course_materials_link','강사자료 드라이브','강의자료 링크',c.course_materials_link),
    ('free_gift_folder_link','무료선물 폴더','강의 선물',c.free_gift_folder_link),
    ('paid_kakao_room_link','유료 단톡방 링크','유료단톡방',c.paid_kakao_room_link)
  ) l(col,label,alias,destination) where nullif(btrim(l.destination),'') is not null
  union all
  select 'course_info','option:'||o.id,c.name||' · '||o.name, to_char(o.sale_price,'FM999,999,999,999,990')||'원',
    '/services/course-operations/'||c.id||'/information',concat_ws(' ',o.name,c.name,c.instructor_name,o.list_price,o.sale_price),c.free_webinar_at
  from public.course_options o join courses c on c.id=o.course_id
  union all
  select 'course_info','info:'||c.id,c.name||' · 강의 정보',c.instructor_name,
    '/services/course-operations/'||c.id||'/information',concat_ws(' ',c.name,c.instructor_name,c.course_differentiation,
    c.paid_course_sessions::text,c.paid_course_gifts::text,'커리큘럼 운영 정보'),c.free_webinar_at from courses c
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
  select 'student','enrollment:'||e.id,label.heading,j.name,
    case when j.is_order_roster and j.course_id is not null then '/services/course-operations/students-settlements/'||j.course_id||'?tab=paid-students'
      else '/services/course-roster/'||j.id end,null,
    case when lower(btrim(label.heading))=lower(btrim(p_query)) then 110 when search_private.compact(label.heading)=q then 105
      when strpos(search_private.compact(label.heading),q)>0 then 85 else 65 end
  from terms cross join member m join public.course_jobs j on j.workspace_id=m.workspace_id
  join public.job_enrollments e on e.job_id=j.id and e.version=j.latest_version
  join search_private.enrollment_terms et on et.enrollment_id=e.id
  cross join lateral (select coalesce(nullif(e.normalized_values->>'studentName',''),nullif(e.normalized_values->>'customerName',''),'수강생') heading) label
  where (p_types is null or 'student'=any(p_types)) and et.keywords like search_private.like_fragment(q)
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
  where k.keywords like search_private.like_fragment(q) and
    (p_types is null or (case when k.kind='free' then 'student' else 'document' end)=any(p_types))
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
limit greatest(0,least(p_limit,100))
$$;

-- Opening the search palette is read-only and must never enroll a user.
create function public.load_dashboard_search_menu(p_user uuid,p_workspace uuid,p_statuses text[])
returns jsonb language sql stable security invoker set search_path='' as $$
  with member as materialized (
    select m.workspace_id from public.workspace_members m join public.workspaces w on w.id=m.workspace_id
    where m.user_id=p_user and m.role::text in ('user','viewer','operator','admin','super_admin')
      and (case when p_workspace is null then w.is_primary else w.id=p_workspace end)
  )
  select coalesce((select jsonb_build_object('status',200,'courses',(
    select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'instructor_name',c.instructor_name,
      'instructor_nickname',c.instructor_nickname,'cohort',c.cohort,'free_webinar_at',c.free_webinar_at,'status',c.status)
      order by c.updated_at desc,c.id),'[]') from public.courses c where c.workspace_id=m.workspace_id and c.status::text=any(p_statuses)),
    'keywords',coalesce((select s.keywords from public.dashboard_menu_search_settings s where s.workspace_id=m.workspace_id),'{}'))
    from member m),'{"status":403}'::jsonb);
$$;
revoke all on function public.load_dashboard_search_menu(uuid,uuid,text[]) from public,anon,authenticated;
grant execute on function public.load_dashboard_search_menu(uuid,uuid,text[]) to service_role;

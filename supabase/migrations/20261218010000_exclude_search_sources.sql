-- Remove only derived search data. Operational records and their access policies stay intact.
drop trigger search_guide on public.workspace_guide_pages;
drop trigger search_document on public.course_documents;
drop trigger search_contract on public.instructor_contracts;
delete from search_private.chunks where kind in ('guide','document','contract');
alter table search_private.chunks drop constraint chunks_kind_check,
  add constraint chunks_kind_check check (kind in ('free','note','trip'));
create or replace function search_private.source_chunks(k text, parent uuid) returns setof search_private.chunks
language plpgsql stable security invoker set search_path = '' as $$
declare w uuid; heading text; body text;
  stride constant integer := 4096;
  -- A 150-character query can expand to 18 Unicode scalars per input scalar in NFKC.
  overlap constant integer := 150 * 18;
begin
  if k='free' then
    return query
    select c.workspace_id,k,c.id,n::integer,0,search_private.plain(a->>'username'),
      search_private.compact(search_private.plain(concat_ws(' ',a->>'username',a->>'email',
        regexp_replace(a->>'phone','[^0-9]','','g'))))
    from public.course_free_students f join public.courses c on c.id=f.course_id
      cross join lateral jsonb_array_elements(f.rows) with ordinality as applicant(a,n)
    where f.course_id=parent;
    return;
  elsif k='trip' then
    select d.workspace_id,d.title,concat_ws(' ','출장보고서',d.author_name,d.final_cost::text,
      d.document->>'name',d.document->>'destination',d.document->>'from',d.document->>'until',
      d.document->>'writtenOn',d.document->>'companions',d.document->>'instructor',
      d.document->>'purpose',d.document->>'otherPurpose',
      case when d.payment_completed then '지급완료' else '미지급' end,
      (select string_agg(r->>'label',' ') from jsonb_array_elements(d.document->'receipts') r))
      into w,heading,body from public.business_trip_reports d where d.id=parent;
  elsif k='note' then
    select workspace_id,summary,search_text into w,heading,body from public.workspace_notes where id=parent;
  end if;
  if w is null then return; end if;
  heading := search_private.plain(heading);
  body := search_private.compact(search_private.plain(body));
  return query
  select w,k,parent,0,n,heading,search_private.compact(heading) || ' ' || substr(body,1+n*stride,stride+overlap)
  from generate_series(0,greatest(0,(length(body)-overlap-1)/stride)) n;
end;
$$;

create or replace function search_private.reconcile() returns void
language plpgsql security definer set search_path = '' as $$
declare src record; r record; good boolean;
begin
  perform search_private.reconcile_enrollment_terms();
  for src in select * from (values
    ('free','course_free_students','course_id'),('note','workspace_notes','id'),
    ('trip','business_trip_reports','id')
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

create or replace function search_private.course_link_fields(c public.courses)
returns table(col text,label text,aliases text,anchor text,registered boolean)
language sql stable security invoker set search_path='' as $$
  with flags as materialized (
    select exists(select from public.course_ad_landings a where a.course_id=c.id and a.variant='google' and a.published) google_published,
      exists(select from public.course_ad_landings a where a.course_id=c.id and a.variant='domestic' and a.published) domestic_published
  ), custom as (
    select item,row_number() over(order by pos)-1 idx
    from jsonb_array_elements(case when jsonb_typeof(c.custom_links)='array' then c.custom_links else '[]' end)
      with ordinality x(item,pos)
    where jsonb_typeof(item->'name')='string' and jsonb_typeof(item->'url')='string'
  )
  select l.* from flags f cross join lateral (values
    ('basic_payment_page_link','결제 링크','결제 주소 결제 페이지 결제하기','course-link-basicPaymentPageLink',nullif(btrim(c.basic_payment_page_link),'') is not null),
    ('payment_link','결제 단축링크','결제 짧은 주소 결제 QR','course-link-paymentLink',nullif(btrim(c.payment_link),'') is not null),
    ('landing_page_link','기본 랜딩페이지','랜딩 링크 신청 링크','course-link-landingPageLink',nullif(btrim(c.landing_page_link),'') is not null),
    ('free_kakao_room_1_link','무료 단톡방 링크','단톡방 링크','switch-destination-chat',nullif(btrim(c.free_kakao_room_1_link),'') is not null),
    ('free_kakao_room_2_link','무료 단톡방2 링크','','course-link-freeKakaoRoom2Link',nullif(btrim(c.free_kakao_room_2_link),'') is not null),
    ('communication_room_link','소통방 링크','','course-link-communicationRoomLink',nullif(btrim(c.communication_room_link),'') is not null),
    ('course_viewing_link','라이브 링크','웨비나 시청 링크 웨비나 링크 유튜브 라이브 유튜브 라이브 링크 유튜브 링크','switch-destination-youtube',coalesce(nullif(btrim(c.course_viewing_link),''),nullif(btrim(c.webinar_youtube_live_url),'')) is not null),
    ('free_gift_link','사후 세일즈 링크','특강참여 선물받기 선물받기','course-link-freeGiftLink',nullif(btrim(c.free_gift_link),'') is not null),
    ('pre_question_form_link','사전 질문 폼','사전 질문 링크 사전질문지 폼주소','course-link-preQuestionFormLink',nullif(btrim(c.pre_question_form_link),'') is not null),
    ('inquiry_link','플친 문의 링크','문의 링크 문의하기','course-link-inquiryLink',nullif(btrim(c.inquiry_link),'') is not null),
    ('course_canva_link','교안 링크','캔바 링크','course-link-courseCanvaLink',nullif(btrim(c.course_canva_link),'') is not null),
    ('course_materials_link','강사자료 드라이브','강의자료 링크','course-link-courseMaterialsLink',nullif(btrim(c.course_materials_link),'') is not null),
    ('free_gift_folder_link','무료선물 폴더','강의 선물','course-link-freeGiftFolderLink',nullif(btrim(c.free_gift_folder_link),'') is not null),
    ('paid_kakao_room_link','유료 단톡방 링크','유료수강생 단톡방 주소','course-link-paidKakaoRoomLink',nullif(btrim(c.paid_kakao_room_link),'') is not null),
    ('pre_question_responses_link','사전질문지 응답지 주소','사전질문 응답지 사전 질문 응답 링크','course-link-preQuestionResponsesLink',nullif(btrim(c.pre_question_responses_link),'') is not null),
    ('paid_kakao_room_2_link','추가 유료수강생 단톡방 주소','추가 유료 단톡방 추가 유료 단톡방 링크 유료 단톡방2','course-link-paidKakaoRoom2Link',nullif(btrim(c.paid_kakao_room_2_link),'') is not null),
    ('paid_chat_question_form_link','유료수강생 단톡방 질문폼 주소','유료 질문폼','course-link-paidChatQuestionFormLink',nullif(btrim(c.paid_chat_question_form_link),'') is not null),
    ('paid_chat_question_responses_link','유료수강생 단톡방 응답지 주소','유료 질문 응답지','course-link-paidChatQuestionResponsesLink',nullif(btrim(c.paid_chat_question_responses_link),'') is not null),
    ('encore_zoom_url','앵콜 줌 링크','앵콜 줌 앵콜 입장링크','switch-destination-zoom',nullif(btrim(c.encore_zoom_url),'') is not null),
    ('free_kakao_room_1_short_link','무료단톡방1 단축주소','무료단톡방 짧은 주소','free-chat-short-url',nullif(btrim(c.free_kakao_room_1_short_link),'') is not null),
    ('free_kakao_room_2_short_link','무료단톡방2 단축주소','무료단톡방2 짧은 주소','course-link-freeKakaoRoom2ShortLink',nullif(btrim(c.free_kakao_room_2_short_link),'') is not null),
    ('landing_page_qr_link','기본 랜딩 QR','기본 랜딩 단축주소','course-link-landingPageQrLink',nullif(btrim(c.landing_page_qr_link),'') is not null),
    ('google_landing_page_link','구글 전용 랜딩','구글 전용 랜딩페이지','course-link-googleLandingPageLink',nullif(btrim(c.google_landing_page_link),'') is not null),
    ('google_landing_page_qr_link','구글 전용 랜딩 QR','구글 전용 랜딩 단축주소','course-link-googleLandingPageQrLink',nullif(btrim(c.google_landing_page_qr_link),'') is not null),
    ('communication_room_short_link','소통방 짧은 주소','소통방 단축주소','course-link-communicationRoomShortLink',nullif(btrim(c.communication_room_short_link),'') is not null),
    ('free_gift_short_link','사후 세일즈 짧은 주소','특강참여 선물받기 단축주소','course-link-freeGiftShortLink',nullif(btrim(c.free_gift_short_link),'') is not null),
    ('google_ad_link','구글 광고 랜딩페이지','구글 광고 랜딩','course-link-googleAdLink',f.google_published),
    ('kakao_ad_link','카카오 광고 랜딩페이지','카카오 광고 랜딩','course-link-kakaoAdLink',f.domestic_published),
    ('naver_ad_link','네이버애즈 랜딩페이지','네이버 광고 랜딩','course-link-naverAdLink',f.domestic_published),
    ('google_ad_short_link','구글 광고 랜딩페이지 짧은 주소','구글 광고 단축주소','course-link-googleAdShortLink',f.google_published and nullif(btrim(c.google_ad_short_link),'') is not null),
    ('kakao_ad_short_link','카카오 광고 랜딩페이지 짧은 주소','카카오 광고 단축주소','course-link-kakaoAdShortLink',f.domestic_published and nullif(btrim(c.kakao_ad_short_link),'') is not null),
    ('naver_ad_short_link','네이버애즈 랜딩페이지 짧은 주소','네이버 광고 단축주소','course-link-naverAdShortLink',f.domestic_published and nullif(btrim(c.naver_ad_short_link),'') is not null)
  ) l(col,label,aliases,anchor,registered)
  union all
  select 'custom:'||idx,coalesce(nullif(btrim(search_private.plain(item->>'name')),''),'추가 링크 '||(idx+1)),
    '추가 링크 기타링크','custom-link-url-'||idx,nullif(btrim(item->>'url'),'') is not null from custom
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
    select 'teacher','intake:'||i.id,search_private.plain(i.title),
      concat_ws(' · ','강사 정보 입력서',nullif(c.name,'')),
      '/services/instructor-intakes/'||i.id,
      search_private.compact(search_private.plain(concat_ws(' ','강사 정보 입력서 프로필',i.title,
        i.answers->>'realName',i.answers->>'nickname',i.answers->>'phone',regexp_replace(i.answers->>'phone','[^0-9]','','g'),
        i.answers->>'email',c.name,c.instructor_name,search_private.intake_profile_text(i.answers))))
    from public.instructor_intakes i left join public.courses c on c.id=i.course_id and c.workspace_id=i.workspace_id
    where i.workspace_id=ws and (types is null or 'teacher'=any(types))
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
  ), hits as (
    select t,id,heading,detail,path,case when lower(btrim(heading))=lower(btrim(query)) then 110
      when search_private.compact(heading)=term then 105 when strpos(search_private.compact(heading),term)>0 then 85 else 65 end priority
    from operations cross join q where term<>'' and (case when char_length(term)<3 then strpos(keywords,term)>0
      else keywords like search_private.like_fragment(term) end)
  )
  select distinct t,id,heading,detail,path,priority from hits order by priority desc,heading,id limit max_hits;
end;
$$;

create or replace function public.run_dashboard_search(p_user uuid, p_workspace uuid, p_query text, p_types text[], p_limit int, p_links jsonb)
returns jsonb language plpgsql volatile security invoker set search_path = '' as $$
declare ws uuid; viewer_role text; hits jsonb; link_revision text; link_state jsonb:='{}';
begin
  select m.workspace_id,m.role::text into ws,viewer_role
  from public.workspace_members m join public.workspaces w on w.id=m.workspace_id
  where m.user_id=p_user and (case when p_workspace is null then w.is_primary else w.id=p_workspace end);
  if ws is null or viewer_role not in ('user','viewer','operator','admin','super_admin') then
    return jsonb_build_object('status',403);
  end if;
  if length(btrim(p_query))>150 or p_limit not between 1 and 100 then return jsonb_build_object('status',400); end if;
  if nullif(btrim(p_query),'') is null or cardinality(p_types)=0 then hits:='[]';
  else
    if not public.consume_dashboard_search_request(p_user) then return jsonb_build_object('status',429); end if;
    if search_private.compact(p_query) ~ '^환불(자|인원|수강생)?(수)?(가|이)?(가장)?많은강의(순위|목록)?(보여줘|알려줘)?[?？]?$' then
      if p_types is null or 'course'=any(p_types) then hits := search_private.refund_ranking(ws,p_limit);
      else hits := '[]'; end if;
      return jsonb_build_object('status',200,'workspace_id',ws,'role',viewer_role,'results',hits,'result_mode','refund_ranking');
    end if;
    if p_types <@ array['ad']::text[] then
      select coalesce(jsonb_agg(to_jsonb(a)-'ordinality' order by ordinality),'[]') into hits
        from search_private.daily_ad_hits(ws,p_query,p_limit) with ordinality a;
      return jsonb_build_object('status',200,'workspace_id',ws,'role',viewer_role,'results',hits);
    end if;
    with intents as (
      select col,label,subject,cohort
      from jsonb_to_recordset(p_links) i(col text,label text,subject text,cohort text)
      where (p_types is null or 'link'=any(p_types)) and subject is not null
    ), link_rows as (
      select 'link'::text source_type,c.id||':'||i.col source_id,c.name||' · '||l.label title,
        concat_ws(' · ',nullif(c.instructor_name,''),nullif(regexp_replace(c.cohort,'기$',''),'')||'기',
          case when not l.registered then '링크 미등록' end) snippet,
        '/services/course-operations/'||c.id||'#'||l.anchor url,95 score,
        (c.free_webinar_at at time zone 'Asia/Seoul')::date-(now() at time zone 'Asia/Seoul')::date days
      from intents i join public.courses c on c.workspace_id=ws
      join lateral search_private.course_link_fields(c) l on l.col=i.col and l.col not like 'custom:%'
      where (nullif(i.cohort,'') is null or regexp_replace(c.cohort,'기$','')||'기'=i.cohort)
        and ((i.subject='' and l.registered) or (i.subject<>'' and exists(select from unnest(array[c.name,c.instructor_name,c.instructor_nickname]) n
          where strpos(search_private.compact(n),search_private.compact(i.subject))>0)))
    ), combined as (
      select to_jsonb(l)-'days' hit,1 batch,row_number() over(order by
        case when days>=0 then 0 when days<0 then 1 else 2 end,abs(days),source_id) pos from link_rows l
      union all
      select to_jsonb(k)-'ordinality',2,ordinality
      from public.search_dashboard_keywords(p_user,ws,p_query,p_types,p_limit) with ordinality k
      union all
      select to_jsonb(o)-'ordinality',3,ordinality
      from search_private.operational_hits(ws,p_query,p_types,p_limit) with ordinality o
      union all
      select to_jsonb(a)-'ordinality',4,ordinality
      from search_private.daily_ad_hits(ws,p_query,p_limit) with ordinality a
      where p_types is null or 'ad'=any(p_types)
      union all
      select to_jsonb(s)-'ordinality',5,ordinality
      from search_private.student_roster_hits(ws,p_query,p_limit) with ordinality s
      where p_types is null or 'student'=any(p_types)
    ), unique_hits as (
      select distinct on (hit->>'source_type',hit->>'source_id') hit,batch,pos
      from combined order by hit->>'source_type',hit->>'source_id',(hit->>'score')::int desc,batch,pos
    ), ranked as (
      select * from unique_hits order by (hit->>'score')::int desc,batch,pos limit p_limit
    )
    select coalesce(jsonb_agg(hit order by (hit->>'score')::int desc,batch,pos),'[]') into hits from ranked;
  end if;
  if nullif(btrim(p_query),'') is not null and (p_types is null or 'link'=any(p_types)) then
    link_revision:=search_private.common_link_revision();
    link_state:=jsonb_build_object('common_link_revision',link_revision)||coalesce((
      select jsonb_build_object('common_link_entries',entries) from search_private.common_link_catalog
      where singleton and revision=link_revision),'{}'::jsonb);
  end if;
  return jsonb_build_object('status',200,'workspace_id',ws,'role',viewer_role,'results',hits)||link_state;
end;
$$;
drop view search_private.webinar_draft_search;
drop function if exists search_private.message_template_hits(uuid,text,integer);

-- Dedicated search routes
drop function public.search_supply_requests(uuid,uuid,boolean,text,integer);
drop function public.search_workday_records(uuid,uuid,text,text,integer);

-- Semantic registry
drop trigger semantic_guide_change on public.workspace_guide_pages;
drop trigger semantic_document_change on public.course_documents;
drop trigger semantic_moved_course_documents on public.courses;
delete from search_private.semantic_sources where kind in ('guide','document')
  or (kind='link' and link_col in ('replay_guide_link','replay_guide_short_link','payment_guide_link','payment_guide_short_link'));
alter table search_private.semantic_sources drop constraint semantic_sources_kind_check,
  add constraint semantic_sources_kind_check check(kind in ('course','event','note','intake','link','course_info',
    'student_free','student_paid','student_partial','student_refund','student_roster'));
create or replace view search_private.semantic_origin_inputs with (security_invoker=true) as
  select 'course'::text kind, c.id source_id, c.workspace_id,
    concat_ws(chr(10),c.name,c.course_differentiation) body,
    array[c.instructor_name,c.instructor_nickname] identifiers,'text'::text format,''::text title
  from public.courses c
  union all select 'event',e.id,e.workspace_id,concat_ws(chr(10),e.title,e.event_date,e.notes),
    array[]::text[],'text','' from public.shared_calendar_events e
  union all select 'note',n.id,n.workspace_id,n.search_text,array[n.author_name],'text','' from public.workspace_notes n
  union all select 'intake',i.id,i.workspace_id,p.body,search_private.intake_profile_names(i.answers),'text',''
    from public.instructor_intakes i cross join lateral (select search_private.intake_profile_text(i.answers) body) p
    where nullif(btrim(p.body),'') is not null
  union all select 'link',r.source_id,r.workspace_id,r.body,r.identifiers,'text',r.title from search_private.registered_course_links r
  union all select 'course_info',c.id,c.workspace_id,p.body,array[c.instructor_name,c.instructor_nickname],'text',c.name
    from public.courses c cross join lateral (select search_private.curriculum_search_text(c.course_differentiation,c.paid_course_sessions,c.paid_course_gifts) body) p
    where p.body<>''
  union all select g.kind,g.source_id,g.workspace_id,g.body,g.identifiers,'text',g.title from search_private.student_contexts g;

create or replace function search_private.visible_semantic_sources(p_user uuid,p_workspace uuid,p_types text[])
returns table(generation uuid,source_type text,source_id text,title text,snippet text,url text)
language sql stable security invoker set search_path='' as $$
  with allowed as materialized (
    select s.* from search_private.semantic_sources s
    where s.workspace_id=p_workspace and exists(select from public.workspace_members m
      where m.workspace_id=p_workspace and m.user_id=p_user and m.role::text in ('user','viewer','operator','admin','super_admin'))
      and (p_types is null or (case s.kind when 'course' then 'course' when 'event' then 'schedule' when 'intake' then 'teacher' when 'link' then 'link' when 'course_info' then 'course_info' when 'student_free' then 'student' when 'student_paid' then 'student' when 'student_partial' then 'student' when 'student_refund' then 'student' when 'student_roster' then 'student' else 'document' end)=any(p_types))

  )
  select s.generation,'course',c.id::text,c.name,concat_ws(' · ',c.instructor_name,nullif(c.cohort,'')||'기'),'/services/course-operations/'||c.id
    from allowed s join public.courses c on s.kind='course' and s.source_id=c.id and s.workspace_id=c.workspace_id
  union all select s.generation,'schedule',e.id::text,e.title,e.event_date::text,'/calendar?date='||e.event_date
    from allowed s join public.shared_calendar_events e on s.kind='event' and s.source_id=e.id and s.workspace_id=e.workspace_id
  union all select s.generation,'document','note:'||n.id||':0',n.summary,'업무 노트','/services/tools/notes/'||n.id
    from allowed s join public.workspace_notes n on s.kind='note' and s.source_id=n.id and s.workspace_id=n.workspace_id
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
  from search_private.claim_semantic_generation(p_workspace,p_model,p_dimensions,array['course','event','note','intake','link','course_info','student_free','student_paid','student_partial','student_refund','student_roster']) c
  cross join lateral search_private.semantic_input(c.generation) i;
$$;
-- Discard derived fields also when an older open editor saves during rollout.
create or replace function search_private.validate_guide_visible_text() returns trigger
language plpgsql set search_path='' as $$
begin
  new.html_visible_text := null;
  new.html_search_fingerprint := null;
  return new;
end $$;
update public.workspace_guide_pages set html_visible_text=null, html_search_fingerprint=null
  where html_visible_text is not null or html_search_fingerprint is not null;
drop function public.repair_guide_search_body(uuid,integer,text,text);
notify pgrst,'reload schema';

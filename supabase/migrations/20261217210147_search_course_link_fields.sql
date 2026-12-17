-- Only labels, internal anchors and the presence of a usable address leave this function.
create function search_private.course_link_fields(c public.courses)
returns table(col text,label text,aliases text,anchor text,registered boolean)
language sql stable security invoker set search_path='' as $$
  with flags as materialized (
    select exists(select from public.course_ad_landings a where a.course_id=c.id and a.variant='google' and a.published) google_published,
      exists(select from public.course_ad_landings a where a.course_id=c.id and a.variant='domestic' and a.published) domestic_published,
      exists(select from public.course_post_sales_pages p where p.course_id=c.id and p.public_enabled
        and nullif(btrim(p.public_url),'') is not null) payment_published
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
    ('payment_guide_link','결제 안내 링크','결제 및 할부 안내','course-payment-guide-url',f.payment_published),
    ('payment_guide_short_link','결제 안내 짧은 주소','결제 안내 단축주소','course-link-paymentGuideShortLink',nullif(btrim(c.payment_guide_short_link),'') is not null),
    ('replay_guide_link','다시보기 안내문 주소','다시보기 안내문 링크','replay-guide-original-url',nullif(btrim(c.replay_guide_link),'') is not null),
    ('replay_guide_short_link','다시보기 안내문 짧은 주소','다시보기 단축주소','course-link-replayGuideShortLink',nullif(btrim(c.replay_guide_short_link),'') is not null),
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
revoke all on function search_private.course_link_fields(public.courses) from public,anon,authenticated;
grant execute on function search_private.course_link_fields(public.courses) to service_role;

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
    '/services/course-operations/'||c.id||'#'||l.anchor,concat_ws(' ',c.instructor_name,c.name,l.label,l.aliases),c.free_webinar_at
  from courses c cross join lateral search_private.course_link_fields(c::public.courses) l
  where (p_types is null or 'link'=any(p_types)) and l.registered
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

create or replace function public.run_dashboard_search(p_user uuid, p_workspace uuid, p_query text, p_types text[], p_limit int, p_links jsonb)
returns jsonb language plpgsql volatile security invoker set search_path = '' as $$
declare ws uuid; viewer_role text; hits jsonb;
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
    with intents as (
      select col,label,subject,cohort
      from jsonb_to_recordset(p_links) i(col text,label text,subject text,cohort text)
      where (p_types is null or 'link'=any(p_types)) and nullif(subject,'') is not null
    ), link_rows as (
      select 'link'::text source_type,c.id||':'||i.col source_id,c.name||' · '||l.label title,
        concat_ws(' · ',nullif(c.instructor_name,''),nullif(regexp_replace(c.cohort,'기$',''),'')||'기',
          case when not l.registered then '링크 미등록' end) snippet,
        '/services/course-operations/'||c.id||'#'||l.anchor url,95 score,
        (c.free_webinar_at at time zone 'Asia/Seoul')::date-(now() at time zone 'Asia/Seoul')::date days
      from intents i join public.courses c on c.workspace_id=ws
      join lateral search_private.course_link_fields(c) l on l.col=i.col and l.col not like 'custom:%'
      where (nullif(i.cohort,'') is null or regexp_replace(c.cohort,'기$','')||'기'=i.cohort)
        and exists(select from unnest(array[c.name,c.instructor_name,c.instructor_nickname]) n
          where strpos(search_private.compact(n),search_private.compact(i.subject))>0)
    ), combined as (
      select to_jsonb(l)-'days' hit,1 batch,row_number() over(order by
        case when days>=0 then 0 when days<0 then 1 else 2 end,abs(days),source_id) pos from link_rows l
      union all
      select to_jsonb(k)-'ordinality',2,ordinality
      from public.search_dashboard_keywords(p_user,ws,p_query,p_types,p_limit) with ordinality k
      union all
      select to_jsonb(o)-'ordinality',3,ordinality
      from search_private.operational_hits(ws,p_query,p_types,p_limit) with ordinality o
    ), unique_hits as (
      select distinct on (hit->>'source_type',hit->>'source_id') hit,batch,pos
      from combined order by hit->>'source_type',hit->>'source_id',(hit->>'score')::int desc,batch,pos
    ), ranked as (
      select * from unique_hits order by (hit->>'score')::int desc,batch,pos limit p_limit
    )
    select coalesce(jsonb_agg(hit order by (hit->>'score')::int desc,batch,pos),'[]') into hits from ranked;
  end if;
  return jsonb_build_object('status',200,'workspace_id',ws,'role',viewer_role,'results',hits);
end;
$$;

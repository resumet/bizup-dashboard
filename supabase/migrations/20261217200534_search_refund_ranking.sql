-- Match the unique-payer and refund eligibility rules in summarizePaidRoster.
-- No payer key or row-level financial data leaves this private aggregation.
create function search_private.refund_ranking(ws uuid, max_hits integer)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with refund_rows as (
    select c.id as course_id, e.id as row_id, e.normalized_phone as phone,
      e.normalized_values as v
    from public.courses c
    join public.course_jobs j on j.course_id = c.id and j.workspace_id = c.workspace_id and j.is_order_roster
    join public.job_enrollments e on e.job_id = j.id and e.version = j.latest_version
    where c.workspace_id = ws
  ), payers as (
    select course_id, coalesce(
      'phone:' || nullif(regexp_replace(phone, '[^0-9]', '', 'g'), ''),
      'email:' || nullif(lower(regexp_replace(normalize(v->>'email', NFKC), '^[[:space:]]+|[[:space:]]+$', '', 'g')), ''),
      'row:' || row_id::text
    ) as payer
    from refund_rows
    where v->'partialRefunded' = 'true'::jsonb or v->>'refundSource' = 'partial_refund'
      or (
        jsonb_typeof(v->'refundedAt') = 'string' and v->>'refundedAt' <> ''
        and v->>'refundSource' is distinct from 'before_webinar_payment'
        and (v->>'refundSource' is distinct from 'order_roster_review'
          or (v->>'refundAmount') ~ '^[0-9]{1,13}([.][0-9]{1,2})?$')
      )
  ), totals as (
    select course_id, count(distinct payer) as people from payers group by course_id
  ), positioned as (
    select c.id, c.name, c.instructor_name, c.cohort, t.people,
      (c.free_webinar_at at time zone 'Asia/Seoul')::date - (now() at time zone 'Asia/Seoul')::date as days
    from totals t join public.courses c on c.id = t.course_id
  ), ranked as (
    select *, row_number() over (order by people desc, case when days >= 0 then 0 when days < 0 then 1 else 2 end,
      abs(days), id) as position
    from positioned
    order by position limit max_hits
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'source_type', 'course', 'source_id', id, 'title', name,
    'snippet', concat_ws(' · ', '환불자 ' || to_char(people, 'FM999,999,999,999,999,999,990') || '명',
      nullif(instructor_name, ''), nullif(regexp_replace(cohort, '기$', ''), '') || '기'),
    'url', '/services/course-operations/students-settlements/' || id || '?tab=paid-students', 'score', 115
  ) order by position), '[]'::jsonb) from ranked;
$$;
revoke all on function search_private.refund_ranking(uuid,integer) from public, anon, authenticated;
grant execute on function search_private.refund_ranking(uuid,integer) to service_role;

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
      where (p_types is null or 'link'=any(p_types)) and nullif(subject,'') is not null and
        col in ('free_kakao_room_1_link','free_kakao_room_2_link','basic_payment_page_link','payment_link',
        'landing_page_link','communication_room_link','course_viewing_link','free_gift_link','pre_question_form_link',
        'inquiry_link','course_canva_link','course_materials_link','free_gift_folder_link','paid_kakao_room_link')
    ), link_rows as (
      select 'link'::text source_type,c.id||':'||i.col source_id,c.name||' · '||i.label title,
        concat_ws(' · ',nullif(c.instructor_name,''),nullif(regexp_replace(c.cohort,'기$',''),'')||'기',
          case when nullif(trim(to_jsonb(c)->>i.col),'') is null then '링크 미등록' end) snippet,
        '/services/course-operations/'||c.id||'#course-links' url,95 score,
        (c.free_webinar_at at time zone 'Asia/Seoul')::date-(now() at time zone 'Asia/Seoul')::date days
      from intents i join public.courses c on c.workspace_id=ws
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

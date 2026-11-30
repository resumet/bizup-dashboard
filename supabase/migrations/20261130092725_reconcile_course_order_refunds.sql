-- Same final payment-state rules as rosterPaymentState in course-orders/eligibility.ts.
create function public.order_roster_payment_state(p_status text, p_paid numeric, p_refunded numeric)
returns text language sql immutable security invoker set search_path = '' as $$
  with status as (select string_to_array(regexp_replace(normalize(p_status, NFKC), '\s', '', 'g'), '/') as parts)
  select case
    when exists (select 1 from unnest(parts) part where part ~ '환불(대기|요청|신청|취소)') then null
    when p_paid > 0 and p_refunded >= p_paid then 'refunded'
    when p_paid > p_refunded and ('부분환불' = any(parts) or ('결제완료' = any(parts) and p_refunded > 0)) then 'partial'
    when parts && array['환불','환불완료','전액환불'] then 'refunded'
    when parts = array['결제완료'] then 'paid'
  end from status
$$;
revoke all on function public.order_roster_payment_state(text,numeric,numeric) from public, anon, authenticated;
grant execute on function public.order_roster_payment_state(text,numeric,numeric) to service_role;

create or replace function public.apply_paid_roster_changes(
  p_course_id uuid,
  p_actor_id uuid,
  p_snapshot jsonb,
  p_changes jsonb
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_course public.courses%rowtype; v_job public.course_jobs%rowtype;
  v_version integer; v_job_id uuid; v_change jsonb;
begin
  select * into v_course from public.courses where id = p_course_id for update;
  if v_course.id is null or not exists (
    select 1 from public.workspace_members where workspace_id = v_course.workspace_id and user_id = p_actor_id
  ) then raise exception '유료수강생 명단을 관리할 권한이 없습니다.'; end if;
  select * into v_job from public.course_jobs where course_id = p_course_id and is_order_roster for update;
  perform 1 from public.course_orders where course_id = p_course_id for update;
  perform 1 from public.job_enrollments where job_id = v_job.id and version = v_job.latest_version for update;
  if public.paid_roster_snapshot(p_course_id, p_actor_id) is distinct from p_snapshot then
    raise exception '주문 또는 수강생 정보가 변경되었습니다. 미리보기를 다시 열어 확인해 주세요.';
  end if;
  if jsonb_typeof(p_changes) is distinct from 'array' or jsonb_array_length(p_changes) not between 1 and 10000 then
    raise exception '반영할 항목을 선택해 주세요.';
  end if;
  for v_change in select value from jsonb_array_elements(p_changes) loop
    if not exists (
      select 1
      from public.course_orders
      where course_id = p_course_id
        and id = (v_change->>'orderId')::uuid
        and public.order_roster_payment_state(status, payment_amount, refund_amount) in ('paid', 'partial')
    ) then
      raise exception '선택한 결제완료 또는 부분환불 주문을 확인해 주세요.';
    end if;
    if v_change->>'targetId' is not null and not exists (select 1 from public.job_enrollments
      where id = (v_change->>'targetId')::uuid and job_id = v_job.id and version = v_job.latest_version) then
      raise exception '변경할 수강생을 확인해 주세요.';
    end if;
    if exists (select 1 from jsonb_array_elements_text(v_change->'removeIds') r where not exists
      (select 1 from public.job_enrollments where id = r.value::uuid and job_id = v_job.id and version = v_job.latest_version)) then
      raise exception '중복 정리 대상을 확인해 주세요.';
    end if;
  end loop;
  if v_job.id is null then
    insert into public.course_jobs(workspace_id, course_id, name, default_course_name, status, latest_version, created_by, is_order_roster)
      values (v_course.workspace_id, p_course_id, v_course.name || ' 유료수강생', v_course.name, 'ready', 0, p_actor_id, true)
      returning * into v_job;
  end if;
  v_job_id := v_job.id; v_version := v_job.latest_version + 1;
  with operations as (
    select (c->>'orderId')::uuid order_id, (c->>'targetId')::uuid target_id, c->'removeIds' remove_ids
    from jsonb_array_elements(p_changes) c
  ), chosen as (
    select o.*, op.target_id, regexp_replace(regexp_replace(normalize(o.phone, NFKC), '[^0-9]', '', 'g'), '^(0082|82)', '') as digits,
      public.order_roster_payment_state(o.status, o.payment_amount, o.refund_amount) = 'partial' as is_partial_refund
    from operations op join public.course_orders o on o.id = op.order_id and o.course_id = p_course_id
  ), mapped as (
    select *, case when digits like '10%' then '0' || digits else digits end as normalized_phone,
      jsonb_build_object(
        'productName', product_name,
        'optionName', option_name,
        'paymentAmount', (case when is_partial_refund then payment_amount - refund_amount else payment_amount end)::text,
        'orderRecordKey', record_key,
        'orderSourceId', order_id,
        'orderPaymentId', payment_id
      ) || case when is_partial_refund then jsonb_build_object(
        'originalPaymentAmount', payment_amount::text,
        'refundAmount', refund_amount::text,
        'partialRefunded', true,
        'orderStatus', status
      ) else '{}'::jsonb end as patch,
      jsonb_build_object(
        '주문항목명', product_name,
        '옵션명', option_name,
        '결제금액', payment_amount::text
      ) || case when is_partial_refund then jsonb_build_object(
        '환불금액', refund_amount::text,
        '현 결제금액', (payment_amount - refund_amount)::text
      ) else '{}'::jsonb end as original_patch
    from chosen
  ), existing as (
    select * from public.job_enrollments where job_id = v_job.id and version = v_job.latest_version
  ), combined as (
    select e.source_row_number as position, e.student_id, e.normalized_phone as phone,
      case when m.target_id is null then e.normalized_values
        else (e.normalized_values - 'refundedAt' - 'refundedBy' - 'refundSource'
          - 'partialRefunded' - 'originalPaymentAmount' - 'refundAmount' - 'refundFraction' - 'orderStatus' - 'orderRefundArchiveOnly') || m.patch
      end as vals,
      e.original_values || coalesce(m.original_patch, '{}'::jsonb) as original,
      e.is_extra_participant, e.is_manually_added
    from existing e left join mapped m on m.target_id = e.id
    where not exists (select 1 from operations op, jsonb_array_elements_text(op.remove_ids) r where r.value = e.id::text)
    union all
    select (select coalesce(max(source_row_number), 1) from existing) + row_number() over(order by m.record_key),
      null::uuid, m.normalized_phone,
      m.patch || jsonb_build_object('courseName', v_course.name, 'customerName', m.member_name,
        'phone', m.normalized_phone, 'email', m.email, 'referrer', m.rs, 'source', m.rs, 'adMedia', m.ad_media,
        'rs', m.rs, 'paymentMethod', m.payment_method, 'paymentId', m.payment_id, 'groupChatJoined', false, 'memo', ''),
      m.original_patch || jsonb_build_object('이름', m.member_name, '연락처', m.phone, '이메일', m.email,
        'RS', m.rs, '결제방법', m.payment_method, '결제ID', m.payment_id), false, false
    from mapped m where m.target_id is null
  )
  insert into public.job_enrollments(job_id, version, student_id, normalized_phone, normalized_values, original_values,
    source_row_number, is_duplicate, is_extra_participant, is_manually_added)
  select v_job.id, v_version, student_id, phone, vals, original, row_number() over(order by position) + 1,
    coalesce(phone, '') <> '' and count(*) over(partition by phone) > 1, is_extra_participant, is_manually_added
  from combined;
  update public.course_jobs set latest_version = v_version,
    valid_count = (select count(*) from public.job_enrollments where job_id = v_job.id and version = v_version and coalesce(normalized_values->>'refundedAt', '') = ''),
    default_course_name = v_course.name, status = 'ready', updated_at = now() where id = v_job.id;
  insert into public.audit_logs(workspace_id, actor_id, event_type, entity_type, entity_id, metadata)
    values(v_course.workspace_id, p_actor_id, 'course_job.orders_reconciled', 'course_job', v_job.id,
      jsonb_build_object('version', v_version, 'changes', (
        select jsonb_agg(change || jsonb_build_object('orderRecordKey',o.record_key))
        from jsonb_array_elements(p_changes) change
        join public.course_orders o on o.id = (change->>'orderId')::uuid and o.course_id = p_course_id
      )));
  return v_job_id;
end;
$$;

revoke all on function public.apply_paid_roster_changes(uuid, uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.apply_paid_roster_changes(uuid, uuid, jsonb, jsonb) to service_role;

create or replace function public.paid_roster_snapshot(p_course_id uuid, p_actor_id uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_course public.courses%rowtype;
  v_job public.course_jobs%rowtype;
begin
  select * into v_course from public.courses where id = p_course_id;
  if v_course.id is null or not exists (
    select 1 from public.workspace_members where workspace_id = v_course.workspace_id and user_id = p_actor_id
  ) then
    raise exception '유료수강생 명단을 관리할 권한이 없습니다.';
  end if;
  select * into v_job from public.course_jobs where course_id = p_course_id and is_order_roster;
  return jsonb_build_object(
    'courseName', v_course.name,
    'webinarDate', (v_course.free_webinar_at at time zone 'Asia/Seoul')::date,
    'jobId', v_job.id,
    'version', coalesce(v_job.latest_version, 0),
    'orders', coalesce((
      select jsonb_agg(to_jsonb(o) order by o.id)
      from public.course_orders o
      where course_id = p_course_id
    ), '[]'::jsonb),
    -- Suppress a retired order only when an audited reconciliation reused that
    -- enrollment for a different purchase still represented on this roster.
    'supersededOrderKeys', coalesce((
      with recursive replacements as (
        select prior.normalized_values->>'orderRecordKey' as old_key, coalesce(change->>'orderRecordKey',successor.record_key) as new_key
        from public.audit_logs log
        cross join lateral jsonb_array_elements(log.metadata->'changes') change
        join public.job_enrollments prior on prior.id = (change->>'targetId')::uuid and prior.job_id = v_job.id
        left join public.course_orders successor on successor.id = (change->>'orderId')::uuid and successor.course_id = p_course_id
        where log.entity_id = v_job.id::text and log.entity_type = 'course_job' and log.event_type = 'course_job.orders_reconciled'
          and prior.normalized_values->>'orderRecordKey' <> coalesce(change->>'orderRecordKey',successor.record_key)
      ), retired(key) as (
        select r.old_key from replacements r join public.job_enrollments current_row
          on current_row.job_id = v_job.id and current_row.version = v_job.latest_version
          and current_row.normalized_values->>'orderRecordKey' = r.new_key
        union
        select r.old_key from replacements r join retired on retired.key = r.new_key
      )
      select jsonb_agg(key order by key) from retired
    ), '[]'::jsonb),
    'enrollments', coalesce((
      select jsonb_agg(to_jsonb(e) order by e.id)
      from public.job_enrollments e
      where job_id = v_job.id and version = v_job.latest_version
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.paid_roster_snapshot(uuid, uuid) from public, anon, authenticated;
grant execute on function public.paid_roster_snapshot(uuid, uuid) to service_role;

create or replace function public.apply_paid_roster_review(
  p_course_id uuid, p_actor_id uuid, p_snapshot jsonb, p_changes jsonb
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_course public.courses%rowtype;
  v_job public.course_jobs%rowtype;
  v_row public.job_enrollments%rowtype;
  v_order public.course_orders%rowtype;
  v_change jsonb;
  v_regular jsonb;
  v_ids uuid[] := '{}';
  v_target uuid;
  v_full boolean;
  v_cancelled boolean;
  v_before boolean;
  v_patch jsonb;
  v_phone text;
  v_source_row integer;
begin
  select * into v_course from public.courses where id = p_course_id for update;
  if v_course.id is null or not exists (select 1 from public.workspace_members where workspace_id = v_course.workspace_id and user_id = p_actor_id) then
    raise exception '유료수강생 명단을 관리할 권한이 없습니다.';
  end if;
  select * into v_job from public.course_jobs where course_id = p_course_id and is_order_roster for update;
  perform 1 from public.course_orders where course_id = p_course_id for update;
  perform 1 from public.job_enrollments where job_id = v_job.id and version = v_job.latest_version for update;
  if public.paid_roster_snapshot(p_course_id, p_actor_id) is distinct from p_snapshot then
    raise exception '주문 또는 수강생 정보가 변경되었습니다. 미리보기를 다시 열어 확인해 주세요.';
  end if;
  if jsonb_typeof(p_changes) is distinct from 'array' or jsonb_array_length(p_changes) not between 1 and 10000 then
    raise exception '반영할 항목을 선택해 주세요.';
  end if;
  if v_job.id is null then
    insert into public.course_jobs(workspace_id,course_id,name,default_course_name,status,latest_version,created_by,is_order_roster)
    values(v_course.workspace_id,p_course_id,v_course.name || ' 유료수강생',v_course.name,'ready',1,p_actor_id,true)
    returning * into v_job;
  elsif v_job.latest_version = 0 then
    update public.course_jobs set latest_version = 1 where id = v_job.id returning * into v_job;
  end if;
  select coalesce(jsonb_agg(change), '[]'::jsonb) into v_regular
  from jsonb_array_elements(p_changes) change where coalesce(change->>'kind','') <> 'remove';

  for v_change in select value from jsonb_array_elements(p_changes) where value->>'kind' = 'remove' loop
    v_target := (v_change->>'targetId')::uuid;
    select * into v_row from public.job_enrollments where id = v_target and job_id = v_job.id and version = v_job.latest_version;
    select * into v_order from public.course_orders where course_id = p_course_id and id = (v_change->>'orderId')::uuid;
    if v_change->>'orderId' is not null and v_order.id is null then raise exception '환불 주문을 다시 확인해 주세요.'; end if;

    v_full := coalesce(public.order_roster_payment_state(v_order.status, v_order.payment_amount, v_order.refund_amount) = 'refunded',false);
    v_cancelled := public.order_roster_payment_state(v_order.status,v_order.payment_amount,v_order.refund_amount) is null
      and regexp_replace(normalize(v_order.status,NFKC),'\s','','g') !~ '환불(대기|요청|신청|취소)'
      and v_order.current_amount = 0 and string_to_array(regexp_replace(normalize(v_order.status,NFKC),'\s','','g'),'/')
      && array['취소','결제취소','주문취소','입금대기취소'];
    v_before := v_order.payment_date < (v_course.free_webinar_at at time zone 'Asia/Seoul')::date;
    if v_target is not null then
      if v_row.id is null or v_target = any(v_ids) or v_row.is_manually_added
        or coalesce(v_row.normalized_values->>'orderRecordKey','') = '' then
        raise exception '제외할 수강생을 다시 확인해 주세요.';
      end if;
      if v_order.record_key is distinct from v_row.normalized_values->>'orderRecordKey' then
        -- A missing old key can be relinked only through a matching stable transaction.
        if exists (select 1 from public.course_orders o where o.course_id = p_course_id and o.record_key = v_row.normalized_values->>'orderRecordKey')
          or (v_order.id is not null and not coalesce(case
            when coalesce(v_order.order_id,'') <> '' and coalesce(v_row.normalized_values->>'orderSourceId','') <> ''
              then v_order.order_id = v_row.normalized_values->>'orderSourceId'
            else nullif(v_order.payment_id,'') = coalesce(nullif(v_row.normalized_values->>'orderPaymentId',''),v_row.normalized_values->>'paymentId')
          end,false)) then raise exception '연결된 환불 주문을 다시 확인해 주세요.'; end if;
      end if;
      if v_order.id is not null and not (v_full or coalesce(v_cancelled,false) or coalesce(v_before,false)) then
        raise exception '취소·환불 또는 웨비나 이전 결제가 아닌 주문은 제외할 수 없습니다.';
      end if;
      if coalesce(v_row.normalized_values->>'refundedAt','') <> '' and not v_full then
        raise exception '제외할 수강생을 다시 확인해 주세요.';
      end if;
      if exists (select 1 from jsonb_array_elements(v_regular) change where change->>'targetId' = v_target::text
        or (change->'removeIds') @> jsonb_build_array(v_target::text)) then
        raise exception '갱신 대상과 제외 대상이 겹칩니다. 미리보기를 다시 확인해 주세요.';
      end if;
    elsif not v_full or coalesce(v_before,false) or greatest(v_order.payment_amount, v_order.refund_amount) <= 0
      or (regexp_replace(normalize(v_order.payment_method,NFKC),'\s','','g') = '가상계좌' and v_order.refund_amount = 0
        and string_to_array(regexp_replace(normalize(v_order.status,NFKC),'\s','','g'),'/') <@ array['전액환불','입금대기','입급대기'])
      or exists (select 1 from public.job_enrollments e where e.job_id = v_job.id and e.version = v_job.latest_version
        and e.normalized_values->>'orderRecordKey' = v_order.record_key) then
      raise exception '추가할 환불 주문을 다시 확인해 주세요.';
    end if;

    v_patch := jsonb_build_object(
      'refundedAt', coalesce(v_order.refund_date::text, nullif(v_row.normalized_values->>'refundedAt',''), now()::text),
      'refundedBy', coalesce(nullif(v_row.normalized_values->>'refundedBy',''),p_actor_id::text),
      'refundSource', case when not v_full and not coalesce(v_cancelled,false) and v_before then 'before_webinar_payment' else 'order_roster_review' end
    );
    if v_full then
      v_patch := v_patch || jsonb_build_object('orderRecordKey',v_order.record_key,'orderSourceId',v_order.order_id,
        'orderPaymentId',v_order.payment_id,'orderStatus',v_order.status,'originalPaymentAmount',v_order.payment_amount::text,
        'paymentAmount',v_order.payment_amount::text,'refundAmount',v_order.refund_amount,
        'productName',v_order.product_name,'optionName',v_order.option_name);
    end if;
    if v_target is not null then
      update public.job_enrollments set normalized_values =
        (case when v_full then normalized_values - 'partialRefunded' - 'refundFraction' else normalized_values end) || v_patch
      where id = v_target;
    else
      v_phone := regexp_replace(regexp_replace(normalize(v_order.phone,NFKC),'[^0-9]','','g'),'^(0082|82)','');
      if v_phone like '10%' then v_phone := '0' || v_phone; end if;
      select coalesce(max(source_row_number),1) + 1 into v_source_row from public.job_enrollments
        where job_id = v_job.id and version = v_job.latest_version;
      insert into public.job_enrollments(job_id, version, normalized_phone, source_row_number, normalized_values, original_values, is_duplicate)
      values(v_job.id,v_job.latest_version,v_phone,v_source_row,
        v_patch || jsonb_build_object('orderRefundArchiveOnly',true,'courseName',v_course.name,'customerName',v_order.member_name,'phone',v_phone,'email',v_order.email,
          'referrer',v_order.rs,'source',v_order.rs,'rs',v_order.rs,'adMedia',v_order.ad_media,'paymentMethod',v_order.payment_method,
          'paymentId',v_order.payment_id,'groupChatJoined',false,'memo',''),
        jsonb_build_object('이름',v_order.member_name,'연락처',v_order.phone,'이메일',v_order.email,'주문항목명',v_order.product_name,
          '옵션명',v_order.option_name,'결제금액',v_order.payment_amount::text,'환불금액',v_order.refund_amount::text,
          '결제방법',v_order.payment_method,'RS',v_order.rs,'결제ID',v_order.payment_id),false)
      returning id into v_target;
    end if;
    v_ids := array_append(v_ids,v_target);
  end loop;
  if jsonb_array_length(v_regular) > 0 then
    perform public.apply_paid_roster_changes(p_course_id,p_actor_id,public.paid_roster_snapshot(p_course_id,p_actor_id),v_regular);
  end if;
  update public.course_jobs j set valid_count = (select count(*) from public.job_enrollments e where e.job_id=j.id
      and e.version=j.latest_version and coalesce(e.normalized_values->>'refundedAt','')=''), updated_at=now()
  where j.id=v_job.id;
  if cardinality(v_ids) > 0 then
    insert into public.audit_logs(workspace_id,actor_id,event_type,entity_type,entity_id,metadata)
    values(v_course.workspace_id,p_actor_id,'course_job.order_removals_approved','course_job',v_job.id,
      jsonb_build_object('version',v_job.latest_version,'enrollmentIds',to_jsonb(v_ids),'changes',p_changes));
  end if;
  return v_job.id;
end;
$$;
revoke all on function public.apply_paid_roster_review(uuid,uuid,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.apply_paid_roster_review(uuid,uuid,jsonb,jsonb) to service_role;

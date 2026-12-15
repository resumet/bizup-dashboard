create or replace function public.sync_paid_roster_order_metadata(
  p_course_id uuid,
  p_actor_id uuid
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_course public.courses%rowtype;
  v_job public.course_jobs%rowtype;
  v_count integer := 0;
begin
  select * into v_course from public.courses where id = p_course_id;
  if v_course.id is null or not exists (
    select 1 from public.workspace_members where workspace_id = v_course.workspace_id and user_id = p_actor_id
  ) then
    raise exception '유료수강생 명단을 업데이트할 권한이 없습니다.';
  end if;
  select * into v_job from public.course_jobs where course_id = p_course_id and is_order_roster order by updated_at desc limit 1;
  if v_job.id is null then return 0; end if;

  with changed as (
    update public.job_enrollments e
    set normalized_values = e.normalized_values || jsonb_build_object(
      'paymentMethod', coalesce(o.payment_method, ''),
      'paymentId', coalesce(o.payment_id, ''),
      'rs', coalesce(o.rs, ''),
      'source', coalesce(o.rs, ''),
      'referrer', coalesce(o.rs, ''),
      'adMedia', coalesce(o.ad_media, ''),
      'inflowType', coalesce(o.inflow_type, ''),
      'paymentAmount', o.current_amount::text
    )
    from public.course_orders o
    where e.job_id = v_job.id
      and e.version = v_job.latest_version
      and e.normalized_values->>'orderRecordKey' = o.record_key
      and (
        coalesce(e.normalized_values->>'paymentMethod', '') is distinct from coalesce(o.payment_method, '')
        or coalesce(e.normalized_values->>'paymentId', '') is distinct from coalesce(o.payment_id, '')
        or coalesce(e.normalized_values->>'rs', '') is distinct from coalesce(o.rs, '')
        or coalesce(e.normalized_values->>'adMedia', '') is distinct from coalesce(o.ad_media, '')
        or coalesce(e.normalized_values->>'inflowType', '') is distinct from coalesce(o.inflow_type, '')
      )
    returning e.id
  )
  select count(*) into v_count from changed;
  if v_count > 0 then
    insert into public.audit_logs(workspace_id, actor_id, event_type, entity_type, entity_id, metadata)
    values (v_course.workspace_id, p_actor_id, 'course_job.order_metadata_reconciled', 'course_job', v_job.id,
      jsonb_build_object('updatedCount', v_count));
  end if;
  return v_count;
end;
$$;

revoke all on function public.sync_paid_roster_order_metadata(uuid, uuid) from public, anon, authenticated;
grant execute on function public.sync_paid_roster_order_metadata(uuid, uuid) to service_role;

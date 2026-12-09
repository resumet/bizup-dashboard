-- Processing details belong to one refund and are absent until entered by staff.
create function public.save_roster_refund_processing(
  p_job_id uuid, p_enrollment_id uuid, p_actor_id uuid, p_refunded_at text,
  p_expected jsonb, p_details jsonb
) returns jsonb
language plpgsql set search_path = '' as $$
declare
  job public.course_jobs%rowtype;
  vals jsonb;
begin
  select j.* into job from public.course_jobs j
  where j.id = p_job_id and exists (
    select 1 from public.workspace_members m where m.workspace_id = j.workspace_id and m.user_id = p_actor_id
  ) for update;
  if not found then raise exception '명단을 찾을 수 없습니다.' using errcode = 'P0002'; end if;

  update public.job_enrollments
  set normalized_values = case when p_details is null then normalized_values - 'refundProcessing'
    else jsonb_set(normalized_values, '{refundProcessing}', p_details) end
  where id = p_enrollment_id and job_id = job.id and version = job.latest_version
    and nullif(normalized_values->>'refundedAt', '') = p_refunded_at
    and (normalized_values->'refundProcessing') is not distinct from p_expected
  returning normalized_values into vals;
  if not found then raise exception '환불 내역이 변경되었습니다.' using errcode = '40001'; end if;

  insert into public.audit_logs(workspace_id,actor_id,event_type,entity_type,entity_id,metadata)
  values (job.workspace_id,p_actor_id,'course_job.refund_processing_updated','course_job',job.id,
    jsonb_build_object('enrollment_id',p_enrollment_id,'version',job.latest_version));
  return vals;
end;
$$;

revoke all on function public.save_roster_refund_processing(uuid, uuid, uuid, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.save_roster_refund_processing(uuid, uuid, uuid, text, jsonb, jsonb) to service_role;

create function public.clear_active_roster_refund_processing() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.normalized_values := new.normalized_values - 'refundProcessing';
  return new;
end;
$$;
revoke all on function public.clear_active_roster_refund_processing() from public, anon, authenticated;

create trigger clear_active_roster_refund_processing
before insert or update of normalized_values on public.job_enrollments
for each row when (
  new.normalized_values ? 'refundProcessing' and nullif(new.normalized_values->>'refundedAt', '') is null
) execute function public.clear_active_roster_refund_processing();

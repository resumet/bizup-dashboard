alter table public.job_enrollments alter column refund_fraction set expression as (
  case when normalized_values->>'refundFraction' in ('1/3', '2/3', '100%')
    then normalized_values->>'refundFraction' end
);

-- Serialize membership changes with roster version changes and commit the count and audit together.
create function public.transition_roster_refund(
  p_job_id uuid, p_version integer, p_enrollment_id uuid, p_actor_id uuid,
  p_expected jsonb, p_refund jsonb, p_student jsonb
) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  job public.course_jobs%rowtype;
  entry public.job_enrollments%rowtype;
  vals jsonb;
  audit_details jsonb;
  event_name text;
begin
  select * into strict job from public.course_jobs where id = p_job_id for update;
  if job.latest_version <> p_version or not exists (
    select 1 from public.workspace_members where workspace_id = job.workspace_id and user_id = p_actor_id
  ) then raise exception '명단을 새로고침해 주세요.'; end if;
  select * into strict entry from public.job_enrollments
  where id = p_enrollment_id and job_id = p_job_id and version = p_version for update;
  vals := entry.normalized_values;
  if vals is distinct from p_expected then raise exception '명단이 변경되었습니다.'; end if;

  if p_refund is not null then
    if nullif(vals->>'refundedAt', '') is not null then raise exception '이미 환불 처리되었습니다.'; end if;
    vals := vals || coalesce(p_student, '{}'::jsonb);
    vals := vals || p_refund || jsonb_build_object(
      'refundedAt', now(), 'refundedBy', p_actor_id,
      'refundStudentName', case when vals->>'hasDifferentStudent' = 'true' then vals->>'studentName' else vals->>'customerName' end,
      'refundStudentPhone', case when vals->>'hasDifferentStudent' = 'true' then vals->>'studentPhone' else entry.normalized_phone end
    );
    event_name := 'course_job.enrollment_refunded';
    audit_details := p_refund;
  else
    if nullif(vals->>'refundedAt', '') is null then raise exception '이미 결제자 명단에 있습니다.'; end if;
    audit_details := jsonb_build_object('refundedAt', vals->>'refundedAt', 'refundFraction', vals->>'refundFraction',
      'refundAmount', vals->>'refundAmount', 'refundSource', vals->>'refundSource');
    if vals->>'originalPaymentAmount' is not null and vals->>'refundSource' = 'order_roster_review' then
      vals := vals || jsonb_build_object('paymentAmount', vals->'originalPaymentAmount');
    end if;
    if vals->>'refundSource' = 'order_roster_review' then vals := vals - 'orderStatus'; end if;
    vals := vals - array['refundedAt','refundedBy','refundPaymentAmount','refundFraction','refundAmount',
      'refundApplicationDate','refundReason','refundReasonDetail','refundStudentName','refundStudentPhone',
      'partialRefunded','originalPaymentAmount','refundSource','orderRefundArchiveOnly'];
    event_name := 'course_job.enrollment_refund_restored';
  end if;

  update public.job_enrollments set normalized_values = vals where id = entry.id;
  update public.course_jobs set updated_at = now(), valid_count = (
    select count(*) from public.job_enrollments where job_id = job.id and version = p_version
      and coalesce(normalized_values->>'refundedAt','') = ''
  ) where id = job.id;
  insert into public.audit_logs(workspace_id,actor_id,event_type,entity_type,entity_id,metadata)
  values (job.workspace_id,p_actor_id,event_name,'course_job',job.id,
    audit_details || jsonb_build_object('enrollment_id',entry.id,'version',p_version));
  return vals;
end;
$$;
revoke all on function public.transition_roster_refund(uuid,integer,uuid,uuid,jsonb,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.transition_roster_refund(uuid,integer,uuid,uuid,jsonb,jsonb,jsonb) to service_role;

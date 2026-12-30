alter table public.courses add column instructor_paid_month date
  check (instructor_paid_month is null or (instructor_settled and extract(day from instructor_paid_month)=1));

create function public.clear_unpaid_instructor_month() returns trigger language plpgsql set search_path='' as $$
begin
  if not new.instructor_settled then new.instructor_paid_month := null; end if;
  return new;
end $$;
revoke all on function public.clear_unpaid_instructor_month() from public,anon,authenticated;
create trigger clear_unpaid_instructor_month before update of instructor_settled on public.courses
for each row execute function public.clear_unpaid_instructor_month();

create view public.course_instructor_payment_months with (security_invoker=true) as
select c.workspace_id, c.id as course_id,
  coalesce(c.instructor_paid_month, date_trunc('month',l.paid_on::timestamp)::date,
    date_trunc('month',a.checked_at at time zone 'Asia/Seoul')::date) as paid_month,
  case when c.instructor_paid_month is not null then 'manual'
       when l.paid_on is not null then 'ledger'
       when a.checked_at is not null then 'recorded' end as source
from public.courses c
left join lateral (
  select max(entry_date) as paid_on from public.cash_ledger_entries
  where workspace_id=c.workspace_id and course_id=c.id and kind='expense'
    and regexp_replace(title,'\s','','g')='강사료지급' and entry_date <= (now() at time zone 'Asia/Seoul')::date
) l on true
left join lateral (
  select min(created_at) as checked_at from public.audit_logs
  where workspace_id=c.workspace_id and entity_id::text=c.id::text and event_type='course_operations.payment_summary_saved'
    and metadata->>'instructorSettled'='true'
    and created_at > coalesce((select max(created_at) from public.audit_logs where workspace_id=c.workspace_id
      and entity_id::text=c.id::text and event_type='course_operations.payment_summary_saved'
      and metadata->>'instructorSettled'='false'),'-infinity'::timestamptz)
) a on true
where c.instructor_settled;
revoke all on public.course_instructor_payment_months from public,anon,authenticated;
grant select on public.course_instructor_payment_months to service_role;

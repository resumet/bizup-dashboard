-- The operator confirmed email marketing opt-in at free registration.
-- No individual consent copy/version or human recorder is supplied by this feed.
alter table public.email_consents alter column recorded_by drop not null,
  add constraint email_consent_recorder check (
    recorded_by is not null or source = '무료강의 신청 시 이메일 광고 수신 동의 (운영자 일괄 확인)'
  );

create function public.register_free_email_consents(course uuid, applicants jsonb, prior_rows jsonb)
returns void language sql security invoker set search_path='' as $$
  with roster as (
    select lower(trim(r->>'email')) address,
      case when r->>'appliedAt' ~ '^\d{4}-\d\d-\d\d[T ]\d\d:\d\d'
        and pg_input_is_valid(r->>'appliedAt','timestamptz')
      then case when r->>'appliedAt' ~ '(Z|[+-]\d\d:?\d\d)$' then (r->>'appliedAt')::timestamptz
        else (r->>'appliedAt')::timestamp at time zone 'Asia/Seoul' end end applied
    from jsonb_array_elements(applicants) r
  ), added as (
    select address,min(applied) applied from roster
    where address ~ '^[^[:space:]@,;<>]+@[^[:space:]@,;<>]+\.[^[:space:]@,;<>]+$'
      and applied <= now()
    group by address
  )
  insert into public.email_consents(course_id,email,granted_at,source,version)
  select course,address,applied,'무료강의 신청 시 이메일 광고 수신 동의 (운영자 일괄 확인)','원문 버전 미제공'
  from added
  where address not in (select lower(trim(r->>'email')) from jsonb_array_elements(prior_rows) r where r->>'email' is not null)
    and not exists (select from public.email_suppressions s where s.email=address)
    and not exists (select from public.email_consents c where c.course_id=course and c.email=address)
  on conflict do nothing;
$$;
revoke all on function public.register_free_email_consents(uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.register_free_email_consents(uuid,jsonb,jsonb) to service_role;

create function public.sync_free_email_consents() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if tg_op='INSERT' then
    perform public.register_free_email_consents(new.course_id,new.rows,'[]');
  elsif new.rows is distinct from old.rows then
    perform public.register_free_email_consents(new.course_id,new.rows,old.rows);
  end if;
  return null;
end $$;
revoke all on function public.sync_free_email_consents() from public,anon,authenticated;
create trigger sync_free_email_consents after insert or update of rows on public.course_free_students
for each row execute function public.sync_free_email_consents();

do $$
begin
  perform public.register_free_email_consents(course_id,rows,'[]') from public.course_free_students;
end $$;

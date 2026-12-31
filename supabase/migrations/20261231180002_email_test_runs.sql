create table public.email_test_runs (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  admin_id uuid not null references auth.users(id) on delete cascade,
  email text not null check (email = lower(trim(email))),
  links jsonb not null check (jsonb_typeof(links) = 'array'),
  created_at timestamptz not null default now(),
  accepted_at timestamptz, delivered_at timestamptz, opened_at timestamptz,
  clicked_at timestamptz, unsubscribed_at timestamptz, reset_at timestamptz,
  failure text
);
create index email_test_lookup on public.email_test_runs(admin_id,course_id,email,created_at desc);
alter table public.email_test_runs enable row level security;
revoke all on public.email_test_runs from public, anon, authenticated;
grant select,insert,update on public.email_test_runs to service_role;

-- Serialize sends per test address. Never clear a customer suppression.
create function public.reserve_email_test(p_id uuid,p_course uuid,p_admin uuid,p_email text,p_links jsonb)
returns text language plpgsql security invoker set search_path = public, pg_temp as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_email,0));
  if exists(select from email_suppressions where email=p_email)
    or exists(select from email_test_runs where email=p_email and failure in ('complained','bounced'))
    then return 'blocked'; end if;
  if exists(select from email_test_runs where admin_id=p_admin and course_id=p_course and email=p_email
    and unsubscribed_at is not null and reset_at is null) then return 'unsubscribed'; end if;
  if exists(select from email_test_runs where email=p_email and created_at>now()-interval '30 seconds')
    then return 'recent'; end if;
  insert into email_test_runs(id,course_id,admin_id,email,links) values(p_id,p_course,p_admin,p_email,p_links);
  return 'ok';
end $$;
revoke all on function public.reserve_email_test(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.reserve_email_test(uuid,uuid,uuid,text,jsonb) to service_role;

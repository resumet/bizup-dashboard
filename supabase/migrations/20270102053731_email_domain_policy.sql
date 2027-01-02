create table public.email_domain_policy (
  singleton boolean primary key default true check (singleton),
  domains text[] not null check (array_position(domains, null) is null)
);
alter table public.email_domain_policy enable row level security;
revoke all on public.email_domain_policy from public, anon, authenticated;
grant select, update(domains) on public.email_domain_policy to service_role;

alter table public.email_jobs drop constraint email_jobs_status_check,
  add constraint email_jobs_status_check check (status in
    ('queued','sending','accepted','delivered','bounced','complained','failed','unsubscribed','domain_excluded'));

-- Includes welcome, automated and manual campaigns as well as throttled retries.
create function public.guard_email_domain() returns trigger
language plpgsql set search_path=public,pg_temp as $$
declare blocked text[];
begin
  select domains into strict blocked from email_domain_policy where singleton;
  if lower(trim(split_part(new.email,'@',2))) = any(blocked) then
    -- email_begin must return false so the worker never calls SES.
    if new.status='sending' then return null; end if;
    new.status := 'domain_excluded';
    new.error := null;
    new.lease := null;
    new.leased_until := null;
  end if;
  return new;
end $$;
create trigger email_domain_guard before insert or update of status,email on public.email_jobs
  for each row when (new.status in ('queued','sending')) execute function public.guard_email_domain();

create function public.exclude_queued_email_domains() returns trigger
language plpgsql set search_path=public,pg_temp as $$
begin
  update email_jobs set status='domain_excluded',error=null,lease=null,leased_until=null
    where status='queued' and lower(trim(split_part(email,'@',2))) = any(new.domains);
  return new;
end $$;
create trigger email_domain_policy_changed after insert or update of domains on public.email_domain_policy
  for each row execute function public.exclude_queued_email_domains();
revoke all on function public.guard_email_domain(),public.exclude_queued_email_domains() from public,anon,authenticated;
insert into public.email_domain_policy(domains) values(array['kakao.com','daum.net','hanmail.net','nate.com']);
notify pgrst,'reload schema';

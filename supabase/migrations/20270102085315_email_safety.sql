-- Fail closed. Only a deliberate operator action can release the latch.
create table public.email_safety (
  singleton boolean primary key default true check(singleton),
  stopped boolean not null default true,
  stopped_at timestamptz default now()
);
alter table public.email_safety enable row level security;
revoke all on public.email_safety from public,anon,authenticated,service_role;
grant select on public.email_safety to service_role;
insert into public.email_safety default values;

alter table public.email_jobs drop constraint email_jobs_status_check,
  add constraint email_jobs_status_check check(status in
  ('queued','sending','accepted','delivered','bounced','complained','failed','unsubscribed','domain_excluded','held','excluded'));
create index email_safety_sent on public.email_jobs(sent_at) where sent_at is not null;
create index email_safety_address on public.email_jobs(lower(trim(email)));

create function public.email_rate_unsafe() returns boolean language sql stable
set search_path=public,pg_temp as $$
 select count(*) > 0 and count(*) filter(where
   exists(select from email_bounce_details d where d.job_id=j.id and lower(d.bounce_type)='permanent')
   or ((j.status='bounced' or exists(select from email_events e where e.job_id=j.id and e.kind='bounced'))
     and not exists(select from email_bounce_details d where d.job_id=j.id)
     and exists(select from email_suppressions s where s.email=lower(trim(j.email)) and s.reason='bounced'))
 ) * 1000 >= count(*) * 18
 from email_jobs j where j.sent_at>=now()-interval '24 hours'
$$;

create function public.email_safety_check(recipient text default null) returns text
language plpgsql security definer set search_path=public,pg_temp as $$
declare addr text:=lower(trim(recipient)); dom text:=split_part(addr,'@',2);
begin
 if not exists(select from email_safety where singleton and not stopped) then return 'stopped'; end if;
 if email_rate_unsafe() then
   update email_safety set stopped=true,stopped_at=now() where singleton and not stopped;
   return 'stopped';
 end if;
 if recipient is null then return 'allow'; end if;
 if dom in ('kakao.com','daum.net','hanmail.net','nate.com') or
    not exists(select from email_domain_policy where singleton and not(dom=any(domains))) or
    exists(select from email_suppressions where email=addr) or
    exists(select from email_jobs j join email_bounce_details d on d.job_id=j.id
       where lower(trim(j.email))=addr and lower(d.bounce_type)='permanent') then return 'excluded'; end if;
 if exists(select from email_jobs j where lower(trim(j.email))=addr and
    (j.status='bounced' or exists(select from email_events e where e.job_id=j.id and e.kind='bounced')))
    or exists(select from email_test_runs where lower(trim(email))=addr and failure='bounced')
    then return 'held'; end if;
 if dom='gmail.com' and not exists(select from email_jobs j where lower(trim(j.email))=addr
    and (j.status='delivered' or exists(select from email_events e where e.job_id=j.id and e.kind='delivered')))
    and not exists(select from email_test_runs where lower(trim(email))=addr and delivered_at is not null)
    then return 'held'; end if;
 return 'allow';
end $$;

create function public.email_trip_stop() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
begin
 perform 1 from email_safety where singleton and not stopped for update;
 if found then perform email_safety_check(null); end if;
 return null;
end $$;
create trigger email_stop_hard after insert or update on public.email_suppressions
 for each row when(new.reason='bounced') execute function public.email_trip_stop();
create trigger email_stop_detail after insert on public.email_bounce_details
 for each row when(lower(new.bounce_type)='permanent') execute function public.email_trip_stop();

create function public.email_guard_stop() returns trigger language plpgsql security definer
set search_path=public,pg_temp as $$
begin
 if not exists(select from email_safety where singleton and not stopped) then
   if new.status='sending' then return null; end if;
   new.status:='held'; new.error:='전체 발송 중지'; new.lease:=null; new.leased_until:=null;
 end if;
 return new;
end $$;
create trigger email_stop_guard before insert or update of status,lease on public.email_jobs
 for each row when(new.status in ('queued','sending')) execute function public.email_guard_stop();
update public.email_jobs set status='held',error='전체 발송 중지',lease=null,leased_until=null where status='queued';
update public.email_settings set paused=true where not paused;
revoke all on function public.email_trip_stop(),public.email_guard_stop(),public.email_rate_unsafe(),public.email_safety_check(text) from public,anon,authenticated;
grant execute on function public.email_safety_check(text) to service_role;
notify pgrst,'reload schema';

-- Keep the stop latch in its current state. An actual resume starts a fresh window.
alter table public.email_safety add column resumed_at timestamptz;
create function public.email_stamp_resume() returns trigger language plpgsql
set search_path=public,pg_temp as $$
begin
  if old.stopped and not new.stopped then new.resumed_at:=clock_timestamp();
  else new.resumed_at:=old.resumed_at; end if;
  return new;
end $$;
create trigger email_resume_clock before update on public.email_safety
 for each row execute function public.email_stamp_resume();

create table public.email_account_holds (
  email text primary key,
  held_at timestamptz not null default now()
);
alter table public.email_account_holds enable row level security;
revoke all on public.email_account_holds from public,anon,authenticated;
grant select,insert on public.email_account_holds to service_role;

-- Preserve raw SES events, opt-outs, complaints and independent hard bounces.
insert into public.email_account_holds(email)
select distinct lower(trim(coalesce(j.email,t.email)))
from public.email_bounce_details d
left join public.email_jobs j on j.id=d.job_id
left join public.email_test_runs t on t.id=d.test_run_id
where lower(d.bounce_sub_type)='accountsuspended' and coalesce(j.email,t.email) is not null
on conflict do nothing;
delete from public.email_suppressions s
 where s.reason='bounced' and exists(select from public.email_account_holds h where h.email=s.email)
 and not exists(
   select from public.email_jobs j where lower(trim(j.email))=s.email and (
     j.status in ('complained','unsubscribed') or
     exists(select from public.email_events e where e.job_id=j.id and e.kind in ('complained','unsubscribed')) or
     (j.status='bounced' and not exists(select from public.email_bounce_details d
       where d.job_id=j.id and lower(d.bounce_sub_type)='accountsuspended'))
   ))
 and not exists(
   select from public.email_bounce_details d
   left join public.email_jobs j on j.id=d.job_id
   left join public.email_test_runs t on t.id=d.test_run_id
   where lower(trim(coalesce(j.email,t.email)))=s.email
     and lower(d.bounce_type)='permanent' and lower(coalesce(d.bounce_sub_type,''))<>'accountsuspended');

-- Count each job once. A delayed bounce from an older run cannot enter the new window.
create function public.email_window_counts() returns table(sent bigint, hard bigint)
language sql stable security definer set search_path=public,pg_temp as $$
 select count(*),count(*) filter(where
   exists(select from email_bounce_details d where d.job_id=j.id and lower(d.bounce_type)='permanent'
     and lower(coalesce(d.bounce_sub_type,''))<>'accountsuspended'))
 from email_jobs j cross join email_safety s
 where s.singleton and s.resumed_at is not null
   and j.sent_at>=greatest(s.resumed_at,now()-interval '24 hours')
   and not exists(select from email_bounce_details d where d.job_id=j.id and lower(d.bounce_sub_type)='accountsuspended')
$$;
create or replace function public.email_rate_unsafe() returns boolean language sql stable
set search_path=public,pg_temp as $$
 select case when sent<100 then hard>=3 else hard*40>=sent end from email_window_counts()
$$;
revoke all on function public.email_window_counts(),public.email_stamp_resume() from public,anon,authenticated;
grant execute on function public.email_window_counts() to service_role;

create or replace function public.email_safety_check(recipient text default null) returns text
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
       where lower(trim(j.email))=addr and lower(d.bounce_type)='permanent'
       and lower(coalesce(d.bounce_sub_type,''))<>'accountsuspended') then return 'excluded'; end if;
 if exists(select from email_account_holds where email=addr) or
    exists(select from email_jobs j where lower(trim(j.email))=addr and
    (j.status='bounced' or exists(select from email_events e where e.job_id=j.id and e.kind='bounced')))
    or exists(select from email_test_runs where lower(trim(email))=addr and failure='bounced')
    then return 'held'; end if;
 if dom='gmail.com' and not exists(select from email_jobs j where lower(trim(j.email))=addr
    and (j.status='delivered' or exists(select from email_events e where e.job_id=j.id and e.kind='delivered')))
    and not exists(select from email_test_runs where lower(trim(email))=addr and delivered_at is not null)
    then return 'held'; end if;
 return 'allow';
end $$;


create or replace function public.record_ses_bounce(
  p_tag text, p_event text, p_time timestamptz, p_message text, p_bounce jsonb
) returns void language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  jid uuid;
  tid uuid;
  address text;
  suspended boolean := lower(coalesce(p_bounce->>'bounceSubType',''))='accountsuspended';
  permanent boolean := p_bounce->>'bounceType' = 'Permanent' and not suspended;
  recipients jsonb := p_bounce->'bouncedRecipients';
begin
  if p_tag like 'test-%' then
    tid := substring(p_tag from 6)::uuid;
    select email into strict address from email_test_runs where id=tid for update;
  elsif p_tag <> 'test' then
    jid := p_tag::uuid;
    select email into strict address from email_jobs where id=jid for update;
  end if;
  if recipients is null or recipients = '[]'::jsonb then
    recipients := '[{}]'::jsonb;
  end if;
  insert into email_bounce_details(provider_event,recipient_index,job_id,test_run_id,
    ses_id,occurred_at,domain,bounce_type,bounce_sub_type,status,diagnostic_code)
  select p_event,idx,jid,tid,p_message,p_time,
    nullif(split_part(lower(trim(coalesce(r->>'emailAddress',address))),'@',2),''),
    p_bounce->>'bounceType',p_bounce->>'bounceSubType',r->>'status',r->>'diagnosticCode'
  from jsonb_array_elements(recipients) with ordinality as items(r,idx)
  on conflict do nothing;
  if not found then return; end if;

  if suspended then
    insert into email_account_holds(email)
    select distinct lower(trim(coalesce(address,r->>'emailAddress')))
      from jsonb_array_elements(recipients) as items(r)
      where nullif(trim(coalesce(address,r->>'emailAddress')),'') is not null
    on conflict do nothing;
  end if;
  if jid is not null then
    -- Existing RPC checks the SES message ID, records the event, suppresses
    -- permanent failures and cancels queued deliveries in this transaction.
    perform email_event(jid,'bounced',p_time,p_event,p_message,permanent);
    -- The detail trigger can run before email_event assigns sent_at.
    if permanent then perform email_safety_check(null); end if;
  else
    if tid is not null then
      update email_test_runs set failure='bounced' where id=tid;
    end if;
    if permanent then
      -- Legacy administrator previews have a "test" tag without a run ID.
      for address in select distinct lower(trim(coalesce(address,r->>'emailAddress')))
        from jsonb_array_elements(recipients) as items(r)
      loop
        if address is null or address='' then continue; end if;
        insert into email_suppressions(email,reason) values(address,'bounced') on conflict do nothing;
        update email_jobs set status='failed',error='bounced' where email=address and status='queued';
      end loop;
    end if;
  end if;
end $$;

notify pgrst,'reload schema';

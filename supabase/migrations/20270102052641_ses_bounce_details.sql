-- One row per SES bounced recipient. SMTP diagnostics may contain personal data.
create table public.email_bounce_details (
  provider_event text not null,
  recipient_index integer not null,
  job_id uuid references public.email_jobs(id) on delete cascade,
  test_run_id uuid references public.email_test_runs(id) on delete cascade,
  ses_id text not null,
  occurred_at timestamptz not null,
  domain text,
  bounce_type text not null,
  bounce_sub_type text,
  status text,
  diagnostic_code text,
  primary key (provider_event, recipient_index)
);
create index email_bounce_details_job on public.email_bounce_details(job_id);
create index email_bounce_details_test on public.email_bounce_details(test_run_id);
alter table public.email_bounce_details enable row level security;
revoke all on public.email_bounce_details from public, anon, authenticated;
grant select,insert on public.email_bounce_details to service_role;

create function public.record_ses_bounce(
  p_tag text, p_event text, p_time timestamptz, p_message text, p_bounce jsonb
) returns void language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  jid uuid;
  tid uuid;
  address text;
  permanent boolean := p_bounce->>'bounceType' = 'Permanent';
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

  if jid is not null then
    -- Existing RPC checks the SES message ID, records the event, suppresses
    -- permanent failures and cancels queued deliveries in this transaction.
    perform email_event(jid,'bounced',p_time,p_event,p_message,permanent);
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
revoke all on function public.record_ses_bounce(text,text,timestamptz,text,jsonb) from public,anon,authenticated;
grant execute on function public.record_ses_bounce(text,text,timestamptz,text,jsonb) to service_role;
notify pgrst,'reload schema';

alter table public.course_ad_landings add column notification_schedule jsonb not null default '[]'::jsonb
  check (jsonb_typeof(notification_schedule)='array');
create table public.ad_notice_batches (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  slot text not null, channel text not null,
  due_at timestamptz not null, config jsonb not null,
  state text not null default 'preparing' check (state in ('preparing','reserved','checking','done','failed','unknown','cancelled')),
  group_id text unique, recipients int not null, sent int not null default 0, failed int not null default 0,
  checked_at timestamptz not null default now(), created_at timestamptz not null default now()
);
create index ad_notice_pending on public.ad_notice_batches(state,due_at);
create index ad_notice_course on public.ad_notice_batches(course_id,created_at desc);
create table public.ad_notice_claims (
  course_id uuid not null, kakao_id text not null, slot text not null, channel text not null,
  batch_id uuid not null references public.ad_notice_batches(id) on delete cascade,
  primary key(course_id,kakao_id,slot,channel),
  foreign key(course_id,kakao_id) references public.course_ad_applications(course_id,kakao_id) on delete cascade
);
create index ad_notice_batch_members on public.ad_notice_claims(batch_id);
alter table public.ad_notice_batches enable row level security;
alter table public.ad_notice_claims enable row level security;
revoke all on public.ad_notice_batches,public.ad_notice_claims from public,anon,authenticated;
grant all on public.ad_notice_batches,public.ad_notice_claims to service_role;

create view public.ad_notice_rules with (security_invoker=true) as
select l.course_id, r->>'slot' slot, ch channel,
  jsonb_build_object('name',c.name,'free_webinar_at',c.free_webinar_at,'free_kakao_room_1_short_link',c.free_kakao_room_1_short_link,
    'code',l.free_chat_code,'template',r->>ch,'time',r->>'time') config,
  (r->>(ch||'Since'))::timestamptz since_at,
  case when r->>'slot'<>'60' then
    (((c.free_webinar_at at time zone 'Asia/Seoul')::date - (r->>'slot')::int) + (r->>'time')::time) at time zone 'Asia/Seoul' end fixed_at
from public.course_ad_landings l join public.courses c on c.id=l.course_id
cross join lateral jsonb_array_elements(l.notification_schedule) r
cross join (values ('alimtalk'),('lms')) channels(ch)
where l.variant='domestic' and r->>(ch||'Since') is not null and c.free_webinar_at is not null;

create view public.ad_notice_candidates with (security_invoker=true) as
select r.course_id,r.slot,r.channel,r.config,a.kakao_id,a.applicant_name,a.phone,t.due_at
from public.ad_notice_rules r join public.course_ad_applications a on a.course_id=r.course_id and a.variant='domestic'
cross join lateral (select coalesce(r.fixed_at,date_trunc('minute',a.applied_at + interval '59.999999 seconds')+interval '60 minutes') as due_at) t
where a.applied_at < t.due_at and t.due_at >= r.since_at and (r.slot <> '60' or a.applied_at >= r.since_at)
and t.due_at >= now()-interval '10 minutes'
and not exists (select 1 from public.ad_notice_claims x where (x.course_id,x.kakao_id,x.slot,x.channel)=(r.course_id,a.kakao_id,r.slot,r.channel));

create view public.ad_notice_counts with (security_invoker=true) as
select course_id,slot,channel,count(*) pending from public.ad_notice_candidates group by course_id,slot,channel;
revoke all on public.ad_notice_rules,public.ad_notice_candidates,public.ad_notice_counts from public,anon,authenticated;
grant select on public.ad_notice_rules,public.ad_notice_candidates,public.ad_notice_counts to service_role;

create function public.claim_ad_notice() returns jsonb language plpgsql set search_path='' as $$
declare job record; batch public.ad_notice_batches; people jsonb;
begin
  if not pg_try_advisory_xact_lock(74218390) then return null; end if;
  update public.ad_notice_batches set state='unknown' where state='preparing' and checked_at<now()-interval '5 minutes';
  update public.ad_notice_batches set state='reserved' where state='checking' and checked_at<now()-interval '5 minutes';
  select b.*,r.config is distinct from b.config as changed into job from public.ad_notice_batches b
    left join public.ad_notice_rules r using(course_id,slot,channel)
    where b.state='reserved' and ((r.config is distinct from b.config and b.due_at>now()+interval '1 minute' and b.checked_at<now()-interval '15 seconds')
      or (b.due_at<=now() and b.checked_at<now()-interval '2 minutes'))
    order by b.due_at limit 1 for update of b skip locked;
  if found then
    update public.ad_notice_batches set state='checking',checked_at=now() where id=job.id;
    return jsonb_build_object('id',job.id,'group',job.group_id,'action',case when job.changed and job.due_at>now()+interval '1 minute' then 'cancel' else 'history' end);
  end if;
  select course_id,slot,channel,config,due_at into job from public.ad_notice_candidates
    where (due_at<=now() or due_at between now()+interval '3 minutes' and now()+interval '10 minutes') order by due_at limit 1;
  if not found then return null; end if;
  insert into public.ad_notice_batches(course_id,slot,channel,due_at,config,recipients)
    values(job.course_id,job.slot,job.channel,job.due_at,job.config,0) returning * into batch;
  with chosen as materialized (
    select * from public.ad_notice_candidates a where a.course_id=job.course_id and a.slot=job.slot and a.channel=job.channel
      and a.due_at=job.due_at and a.config=job.config order by a.kakao_id limit 3000
  ), claimed as (
    insert into public.ad_notice_claims(course_id,kakao_id,slot,channel,batch_id)
    select course_id,kakao_id,slot,channel,batch.id from chosen on conflict do nothing returning kakao_id
  ) select jsonb_agg(jsonb_build_object('name',a.applicant_name,'phone',a.phone)) into people from chosen a join claimed using(kakao_id);
  if people is null then delete from public.ad_notice_batches where id=batch.id; return null; end if;
  update public.ad_notice_batches set recipients=jsonb_array_length(people) where id=batch.id;
  return jsonb_build_object('id',batch.id,'action','send','channel',job.channel,'config',job.config,'due',job.due_at,'people',people);
end $$;
create function public.release_cancelled_ad_notice(batch uuid) returns void language plpgsql set search_path='' as $$
begin
  update public.ad_notice_batches set state='cancelled' where id=batch and state='checking';
  if found then delete from public.ad_notice_claims where batch_id=batch; end if;
end $$;
revoke all on function public.claim_ad_notice(),public.release_cancelled_ad_notice(uuid) from public,anon,authenticated;
grant execute on function public.claim_ad_notice(),public.release_cancelled_ad_notice(uuid) to service_role;

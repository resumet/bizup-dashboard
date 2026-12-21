-- The seven ordered days and their blocks are saved as one document. Editing a
-- draft never mutates a published snapshot or changes a visitor's identity.
create table public.warmup_campaigns (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  slug text unique not null check(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  draft jsonb not null,
  published jsonb,
  status text not null default 'draft' check(status in ('draft','scheduled','published','archived')),
  revision int not null default 1, version int not null default 0,
  published_by uuid, created_by uuid not null,
  published_at timestamptz, scheduled_at timestamptz,
  updated_at timestamptz not null default now(), created_at timestamptz not null default now(),
  check(status not in ('published','scheduled') or published is not null),
  check(status <> 'scheduled' or scheduled_at is not null)
);
create index warmup_courses on public.warmup_campaigns(course_id);
create index warmup_workspace on public.warmup_campaigns(workspace_id,updated_at desc);
create table public.warmup_versions(
  campaign_id uuid references public.warmup_campaigns on delete cascade,
  version int not null, snapshot jsonb not null, published_by uuid not null, published_at timestamptz not null,
  image_ref_id uuid not null default gen_random_uuid(), primary key(campaign_id,version)
);
create function public.warmup_snapshot() returns trigger language plpgsql set search_path='' as $$
begin
  if new.version<>old.version then
    insert into public.warmup_versions(campaign_id,version,snapshot,published_by,published_at)
    values(new.id,new.version,new.published,new.published_by,new.published_at);
  end if;
  return new;
end $$;
create trigger warmup_version after update of version on public.warmup_campaigns
  for each row execute function public.warmup_snapshot();

create table public.warmup_visitors(
  campaign_id uuid references public.warmup_campaigns on delete cascade,
  id uuid not null, kakao_id text, name text, phone text, email text,
  first_source text not null, last_source text not null,
  first_seen_at timestamptz not null default now(), last_seen_at timestamptz not null default now(),
  primary key(campaign_id,id)
);
create index warmup_account on public.warmup_visitors(campaign_id,kakao_id) where kakao_id is not null;
create table public.warmup_events(
  campaign_id uuid not null, visitor_id uuid not null, id uuid not null,
  version int not null, day_number smallint check(day_number between 1 and 7), block_id uuid,
  event_name text not null, metadata jsonb not null default '{}',
  question_status text not null default '미확인' check(question_status in ('미확인','확인','라이브 답변 예정','답변 완료')),
  created_at timestamptz not null default now(),
  primary key(campaign_id,visitor_id,id),
  foreign key(campaign_id,visitor_id) references public.warmup_visitors on delete cascade
);
create index warmup_by_time on public.warmup_events(campaign_id,created_at,id);
-- Read one record per visitor instead of a separate API page for every 500
-- impressions. The raw event log stays intact for replay and diagnostics.
create view public.warmup_activity with (security_invoker=true) as
select v.*, coalesce((
  select jsonb_agg(jsonb_build_object(
    'id',e.id,'visitor_id',e.visitor_id,'day_number',e.day_number,'block_id',e.block_id,
    'event_name',e.event_name,'metadata',e.metadata,'question_status',e.question_status,
    'created_at',e.created_at) order by e.created_at,e.id)
  from public.warmup_events e
  where e.campaign_id=v.campaign_id and e.visitor_id=v.id
    and e.event_name not in ('page_view','content_view','video_start','video_complete','login_click')
    and (e.event_name<>'video_progress' or e.metadata->>'progress'='70')
),'[]'::jsonb) as history
from public.warmup_visitors v;
revoke all on public.warmup_activity from public,anon,authenticated;
grant select on public.warmup_activity to service_role;
create table public.warmup_limits(
  bucket text primary key, period timestamptz not null, hits int not null
);
alter table public.warmup_campaigns enable row level security;
alter table public.warmup_versions enable row level security;
alter table public.warmup_visitors enable row level security;
alter table public.warmup_events enable row level security;
alter table public.warmup_limits enable row level security;
revoke all on public.warmup_campaigns,public.warmup_versions,public.warmup_visitors,public.warmup_events,public.warmup_limits from public,anon,authenticated;
grant select,insert,update on public.warmup_campaigns,public.warmup_visitors,public.warmup_events,public.warmup_limits to service_role;
grant select,insert on public.warmup_versions to service_role;
grant delete on public.warmup_limits to service_role;

create function public.warmup_record(p_campaign uuid,p_version int,p_visitor uuid,p_bucket text,p_event jsonb,p_profile jsonb default null)
returns text language plpgsql security invoker set search_path='' as $$
declare
  hits_now int;
  source_value text:=coalesce(nullif(p_event->>'source',''),'direct');
  current_account text;
  kind text:=p_event->>'name';
begin
  perform 1 from public.warmup_campaigns where id=p_campaign and version=p_version and
    (status='published' or (status='scheduled' and scheduled_at<=now())) for share;
  if not found then return 'stale'; end if;
  insert into public.warmup_limits as l values(p_bucket,date_trunc('minute',now()),1)
    on conflict(bucket) do update set hits=case when l.period=excluded.period then l.hits+1 else 1 end,
    period=excluded.period returning hits into hits_now;
  if hits_now>(case when kind='campaign_enter' then 240 else 90 end) then return 'limited'; end if;
  if random()<0.005 then delete from public.warmup_limits where period<now()-interval '1 day'; end if;
  if kind='campaign_enter' then
    insert into public.warmup_visitors(campaign_id,id,first_source,last_source)
      values (p_campaign,p_visitor,source_value,source_value) on conflict do nothing;
  end if;
  select kakao_id into current_account from public.warmup_visitors where campaign_id=p_campaign and id=p_visitor for update;
  if not found then return 'missing'; end if;
  if p_profile is not null then
    if kind<>'login_complete' or p_profile->>'id' is null or (current_account is not null and current_account<>p_profile->>'id') then return 'conflict'; end if;
    update public.warmup_visitors set kakao_id=p_profile->>'id',name=p_profile->>'name',phone=p_profile->>'phone',email=p_profile->>'email'
      where campaign_id=p_campaign and id=p_visitor;
  end if;
  update public.warmup_visitors set last_seen_at=now(),
    last_source=case when kind='campaign_enter' and source_value<>'direct' then source_value else last_source end
    where campaign_id=p_campaign and id=p_visitor;
  insert into public.warmup_events(campaign_id,visitor_id,id,version,day_number,block_id,event_name,metadata)
    values(p_campaign,p_visitor,(p_event->>'id')::uuid,p_version,(p_event->>'day')::smallint,
      (p_event->>'block')::uuid,kind,coalesce(p_event->'meta','{}')) on conflict do nothing;
  return 'ok';
end $$;
revoke all on function public.warmup_record(uuid,int,uuid,text,jsonb,jsonb),public.warmup_snapshot() from public,anon,authenticated;
grant execute on function public.warmup_record(uuid,int,uuid,text,jsonb,jsonb),public.warmup_snapshot() to service_role;
create trigger warmup_draft_images after insert or update of draft or delete on public.warmup_campaigns
  for each row execute function editor_images_internal.sync_refs('id','draft','');
create trigger warmup_version_images after insert or delete on public.warmup_versions
  for each row execute function editor_images_internal.sync_refs('image_ref_id','snapshot','');

create table public.course_landing_metrics (
  course_id uuid not null references public.courses(id) on delete cascade,
  source text not null check (source in ('google','naver','kakao')),
  started_at timestamptz not null default now(),
  visits bigint not null default 0,
  clicks bigint not null default 0,
  primary key(course_id,source)
);
alter table public.course_landing_metrics enable row level security;
revoke all on public.course_landing_metrics from public,anon,authenticated;
grant select,insert,update on public.course_landing_metrics to service_role;

create function public.record_landing_metric(p_course uuid, p_source text, p_event text)
returns void language sql security invoker set search_path = '' as $$
  insert into public.course_landing_metrics as m(course_id,source,visits,clicks)
  select p_course,p_source,(p_event='visit')::int,(p_event='click')::int
  where p_event in ('visit','click') and exists (
    select 1 from public.course_ad_landings where course_id=p_course and published
    and variant=case when p_source='google' then 'google' else 'domestic' end
  )
  on conflict(course_id,source) do update set visits=m.visits+excluded.visits, clicks=m.clicks+excluded.clicks;
$$;
revoke all on function public.record_landing_metric(uuid,text,text) from public,anon,authenticated;
grant execute on function public.record_landing_metric(uuid,text,text) to service_role;

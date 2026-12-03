create table public.webinar_viewer_recordings (
  course_id uuid not null references public.courses(id) on delete cascade,
  webinar_day date not null,
  run_id text not null,
  started_at timestamptz not null,
  primary key (course_id, webinar_day)
);

create table public.webinar_viewer_samples (
  course_id uuid not null,
  webinar_day date not null,
  scheduled_at timestamptz not null,
  measured_at timestamptz not null,
  video_id text not null,
  viewers bigint check (viewers >= 0),
  status text not null check (status in ('measured','unavailable','not_live','invalid_link','api_error')),
  check ((status = 'measured') = (viewers is not null)),
  primary key (course_id, webinar_day, scheduled_at),
  foreign key (course_id, webinar_day) references public.webinar_viewer_recordings on delete cascade
);

alter table public.webinar_viewer_recordings enable row level security;
alter table public.webinar_viewer_samples enable row level security;
revoke all on public.webinar_viewer_recordings, public.webinar_viewer_samples from public, anon, authenticated;
grant select on public.webinar_viewer_recordings, public.webinar_viewer_samples to authenticated;
grant select, insert on public.webinar_viewer_recordings, public.webinar_viewer_samples to service_role;
create policy "workspace reads viewer recordings" on public.webinar_viewer_recordings for select to authenticated
  using (exists (select 1 from public.courses c where c.id = course_id and public.is_workspace_member(c.workspace_id)));
create policy "workspace reads viewer samples" on public.webinar_viewer_samples for select to authenticated
  using (exists (select 1 from public.courses c where c.id = course_id and public.is_workspace_member(c.workspace_id)));

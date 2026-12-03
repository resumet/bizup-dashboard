alter table public.webinar_viewer_recordings
  add column recording_status text not null default 'legacy'
    check (recording_status in ('legacy', 'waiting', 'live', 'ended', 'stopped')),
  add column live_ended_at timestamptz;

grant update (run_id, recording_status, live_ended_at)
  on public.webinar_viewer_recordings to service_role;

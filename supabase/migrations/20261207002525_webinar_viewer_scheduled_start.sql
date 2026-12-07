alter table public.webinar_viewer_recordings
  add column scheduled_start_at timestamptz
  check ((scheduled_start_at at time zone 'Asia/Seoul')::date = webinar_day);

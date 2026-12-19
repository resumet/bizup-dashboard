alter table public.course_youtube_appearances
  add column if not exists filming_completed boolean not null default false;

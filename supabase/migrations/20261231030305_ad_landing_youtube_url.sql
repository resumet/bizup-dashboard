alter table public.course_ad_landings
  add column youtube_url text not null default '' check (length(youtube_url) <= 2048);

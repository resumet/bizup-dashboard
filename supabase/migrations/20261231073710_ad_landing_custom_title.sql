alter table public.course_ad_landings
  add column landing_title text not null default ''
  check (char_length(landing_title) <= 300);

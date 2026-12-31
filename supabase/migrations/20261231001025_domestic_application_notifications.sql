alter table public.course_ad_landings
  add column notify_alimtalk boolean not null default false,
  add column notify_lms boolean not null default false,
  add column free_chat_code text not null default '';
alter table public.course_ad_applications
  add column alimtalk_status text check (alimtalk_status in ('accepted','failed','unknown')),
  add column lms_status text check (lms_status in ('accepted','failed','unknown'));

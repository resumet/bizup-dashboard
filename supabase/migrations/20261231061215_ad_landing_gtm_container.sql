alter table public.course_ad_landings
  add column gtm_container_id text not null default ''
  check (gtm_container_id = '' or gtm_container_id ~ '^GTM-[A-Z0-9]{4,32}$');

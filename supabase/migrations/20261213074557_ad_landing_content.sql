alter table public.course_ad_landings
  add column additional_images text[] not null default '{}',
  add column notice text not null default '';

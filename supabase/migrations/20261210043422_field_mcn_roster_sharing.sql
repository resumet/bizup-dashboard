alter table public.course_free_students
  add column field_mcn_share_enabled boolean not null default false,
  add column field_mcn_share_masked boolean not null default true;

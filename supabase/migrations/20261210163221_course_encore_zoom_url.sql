alter table public.courses
  add column encore_zoom_url text not null default ''
  check (char_length(encore_zoom_url) <= 2000);

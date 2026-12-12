create table public.webinar_chat_warmups (
  course_id uuid not null references public.courses(id) on delete cascade,
  days_before smallint not null check (days_before between 0 and 5),
  body text not null default '' check (char_length(body) <= 30000),
  image_webp bytea check (octet_length(image_webp) between 1 and 4194304),
  has_image boolean generated always as (image_webp is not null) stored,
  revision integer not null default 1 check (revision > 0),
  primary key (course_id, days_before)
);

alter table public.webinar_chat_warmups enable row level security;
revoke all on public.webinar_chat_warmups from public, anon, authenticated;
grant select, insert, update on public.webinar_chat_warmups to service_role;

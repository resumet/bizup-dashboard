create table public.email_letter_snapshots (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  template_id uuid not null,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  html text not null check (octet_length(html) between 1 and 100000)
);
create index email_letter_snapshots_course_idx on public.email_letter_snapshots(course_id);
alter table public.email_letter_snapshots enable row level security;
revoke all on public.email_letter_snapshots from public,anon,authenticated;
grant select,insert,delete on public.email_letter_snapshots to service_role;
create table public.email_full_letters (
 id uuid primary key default gen_random_uuid(),
 course_id uuid not null references public.courses(id) on delete cascade,
 draft jsonb not null,
 published jsonb,
 updated_by uuid not null,
 updated_at timestamptz not null default now()
);
create index email_full_letters_course_idx on public.email_full_letters(course_id,updated_at desc);
alter table public.email_full_letters enable row level security;
revoke all on public.email_full_letters from public,anon,authenticated;
grant select,insert,update,delete on public.email_full_letters to service_role;

-- Each public URL identifies one round. Neither the code nor the roster is publicly readable.
create table public.course_attendance_books (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  round smallint not null check (round in (1,2)),
  code text not null check (code ~ '^[0-9]{6}$'),
  notice text not null default '' check (char_length(notice) <= 1000),
  published boolean not null default false,
  version integer not null default 1 check (version > 0),
  unique (course_id, round),
  unique (course_id, code)
);

create table public.course_attendance_entries (
  book_id uuid not null references public.course_attendance_books(id) on delete cascade,
  kakao_id text not null check (kakao_id ~ '^[0-9]+$'),
  name text not null check (btrim(name) <> ''),
  phone text not null check (btrim(phone) <> ''),
  email text not null check (btrim(email) <> ''),
  course_name text not null,
  attended_at timestamptz not null default now(),
  primary key (book_id, kakao_id)
);
create index course_attendance_entries_time on public.course_attendance_entries(book_id, attended_at desc, kakao_id);

-- Per-account limits survive refreshes, repeated OAuth flows and concurrent server instances.
create table public.course_attendance_attempts (
  book_id uuid not null references public.course_attendance_books(id) on delete cascade,
  kakao_id text not null,
  started_at timestamptz not null default now(),
  attempts integer not null default 1,
  primary key (book_id, kakao_id)
);

alter table public.course_attendance_books enable row level security;
alter table public.course_attendance_entries enable row level security;
alter table public.course_attendance_attempts enable row level security;
revoke all on public.course_attendance_books, public.course_attendance_entries, public.course_attendance_attempts from public, anon, authenticated;
grant select, insert, update on public.course_attendance_books to service_role;
grant select, insert on public.course_attendance_entries to service_role;
grant select, insert, update, delete on public.course_attendance_attempts to service_role;

create function public.record_course_attendance(
  p_book_id uuid, p_code text, p_kakao_id text, p_name text, p_phone text, p_email text
) returns text language plpgsql security invoker set search_path = '' as $$
declare
  expected_code text;
  title text;
  tries integer;
begin
  select b.code, c.name into expected_code, title
  from public.course_attendance_books b join public.courses c on c.id = b.course_id
  where b.id = p_book_id and b.published for share of b;
  if not found then return 'closed'; end if;

  if exists (select 1 from public.course_attendance_entries where book_id = p_book_id and kakao_id = p_kakao_id)
    then return 'duplicate'; end if;
  insert into public.course_attendance_attempts as a (book_id, kakao_id)
  values (p_book_id, p_kakao_id)
  on conflict (book_id, kakao_id) do update set
    attempts = case when a.started_at <= now() - interval '5 minutes' then 1 else least(a.attempts + 1, 6) end,
    started_at = case when a.started_at <= now() - interval '5 minutes' then now() else a.started_at end
  returning attempts into tries;
  if tries > 5 then return 'limited'; end if;
  if p_code is distinct from expected_code then return 'invalid'; end if;

  insert into public.course_attendance_entries(book_id,kakao_id,name,phone,email,course_name)
    values (p_book_id,p_kakao_id,p_name,p_phone,p_email,title) on conflict do nothing;
  if not found then return 'duplicate'; end if;
  delete from public.course_attendance_attempts where book_id = p_book_id and kakao_id = p_kakao_id;
  return 'recorded';
end;
$$;
revoke all on function public.record_course_attendance(uuid,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_course_attendance(uuid,text,text,text,text,text) to service_role;

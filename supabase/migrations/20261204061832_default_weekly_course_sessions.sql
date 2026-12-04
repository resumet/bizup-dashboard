create function public.default_weekly_course_sessions(p_starts_at timestamptz)
returns jsonb language sql volatile set search_path = '' as $$
  select jsonb_agg(jsonb_build_object(
    'id', gen_random_uuid(), 'number', week + 1, 'format', '온라인',
    'date', to_char((p_starts_at at time zone 'Asia/Seoul')::date + 7 * week, 'YYYY-MM-DD'),
    'time', '20:00', 'title', '', 'details', ''
  ) order by week)
  from generate_series(0, 7) as weeks(week);
$$;

create function public.seed_course_curriculum() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.paid_course_sessions = '[]'::jsonb then
    new.paid_course_sessions := public.default_weekly_course_sessions(new.starts_at);
  end if;
  return new;
end;
$$;

create trigger seed_course_curriculum before insert on public.courses
for each row execute function public.seed_course_curriculum();

update public.courses
set paid_course_sessions = public.default_weekly_course_sessions(starts_at),
    course_info_revision = course_info_revision + 1
where paid_course_sessions = '[]'::jsonb;

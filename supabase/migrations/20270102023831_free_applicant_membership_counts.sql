-- Group the saved signup flags without returning individual applicant records.
create function public.free_applicant_membership_counts(p_workspace_id uuid, p_course_ids uuid[])
returns table(course_id uuid, flags jsonb)
language sql stable security invoker set search_path = ''
as $$
  select f.course_id, jsonb_object_agg(g.flag, g.n)
  from public.course_free_students f
  join public.courses c on c.id = f.course_id
  cross join lateral (
    select coalesce(a.item->>'isNewUser', '') as flag, count(*) as n
    from jsonb_array_elements(f.rows) as a(item)
    group by 1
  ) g
  where c.workspace_id = p_workspace_id and f.course_id = any(p_course_ids)
  group by f.course_id;
$$;

revoke all on function public.free_applicant_membership_counts(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.free_applicant_membership_counts(uuid, uuid[]) to service_role;

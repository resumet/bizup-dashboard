-- Keep one result per course so the API row limit cannot truncate individual channels.
create function public.free_applicant_membership_by_channel(p_workspace_id uuid, p_course_ids uuid[])
returns table(course_id uuid, groups jsonb)
language sql stable security invoker set search_path = ''
as $$
  select f.course_id, jsonb_agg(to_jsonb(g))
  from public.course_free_students f
  join public.courses c on c.id = f.course_id
  cross join lateral (
    select a.item->>'inflowPath' as "inflowPath",
           a.item->>'mediaChannel' as "mediaChannel",
           a.item->>'isNewUser' as "isNewUser",
           count(*) as applications
    from jsonb_array_elements(f.rows) as a(item)
    group by 1, 2, 3
  ) g
  where c.workspace_id = p_workspace_id and f.course_id = any(p_course_ids)
  group by f.course_id;
$$;

revoke all on function public.free_applicant_membership_by_channel(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.free_applicant_membership_by_channel(uuid, uuid[]) to service_role;

create function public.replace_course_orders(
  p_course_id uuid, p_actor_id uuid, p_file_name text, p_rows jsonb
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_import_id uuid;
begin
  -- import_course_orders checks membership and locks the course until this transaction commits.
  v_import_id := public.import_course_orders(p_course_id, p_actor_id, p_file_name, p_rows);
  delete from public.course_orders where course_id = p_course_id and import_id <> v_import_id;
  return v_import_id;
end;
$$;

revoke all on function public.replace_course_orders(uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.replace_course_orders(uuid, uuid, text, jsonb) to service_role;
notify pgrst, 'reload schema';

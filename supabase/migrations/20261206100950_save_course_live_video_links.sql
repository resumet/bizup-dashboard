create function public.save_course_live_video_links(p_course_id uuid, p_workspace_id uuid, p_expected_ids uuid[], p_rows jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  current_ids uuid[];
  current_rows jsonb;
  result jsonb;
begin
  perform 1 from public.courses where id = p_course_id and workspace_id = p_workspace_id for update;
  if not found then raise exception 'course_not_found'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 50 then
    raise exception 'invalid_video_list';
  end if;
  select coalesce(array_agg(id order by sort_order, id), '{}'::uuid[]),
         coalesce(jsonb_agg(jsonb_build_object('name',name,'videoUrl',video_url,'note',note) order by sort_order, id), '[]'::jsonb)
    into current_ids, current_rows from public.course_live_videos where course_id = p_course_id;
  if current_rows <> p_rows then
    if current_ids is distinct from p_expected_ids then raise exception 'video_list_changed'; end if;
    delete from public.course_live_videos where course_id = p_course_id;
    insert into public.course_live_videos(course_id, sort_order, name, video_url, note)
    select p_course_id, position - 1, video->>'name', video->>'videoUrl', video->>'note'
      from jsonb_array_elements(p_rows) with ordinality as items(video, position);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'videoUrl',video_url,'note',note) order by sort_order, id), '[]'::jsonb)
    into result from public.course_live_videos where course_id = p_course_id;
  return result;
end;
$$;
revoke all on function public.save_course_live_video_links(uuid, uuid, uuid[], jsonb) from public, anon, authenticated;
grant execute on function public.save_course_live_video_links(uuid, uuid, uuid[], jsonb) to service_role;
notify pgrst, 'reload schema';

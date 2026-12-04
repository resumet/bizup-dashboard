create function public.reset_course_information_section(
  p_course uuid, p_workspace uuid, p_token uuid, p_revision integer, p_section text, p_options jsonb
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  target uuid := p_course;
  course public.courses%rowtype;
  defaults jsonb;
  revision integer;
begin
  if p_token is not null then
    if p_section not in ('sessions','gifts') then raise exception 'Forbidden section'; end if;
    select course_id into target from public.course_information_shares
      where token = p_token and enabled for share;
    if not found then return '{"unavailable":true}'::jsonb; end if;
  end if;
  select * into course from public.courses where id = target
    and (p_token is not null or workspace_id = p_workspace) for update;
  if not found then return '{"unavailable":true}'::jsonb; end if;
  if course.course_info_revision is distinct from p_revision then return null; end if;

  case p_section
    when 'gifts' then
      defaults := public.initial_paid_course_gifts();
      update public.courses set paid_course_gifts = defaults, paid_course_gift_folder_link = '',
        course_info_revision = course_info_revision + 1 where id = target
        returning course_info_revision into revision;
    when 'sessions' then
      defaults := public.default_weekly_course_sessions(course.starts_at);
      revision := public.save_course_information(course.workspace_id,target,p_revision,'sessions',defaults);
    when 'options' then
      select jsonb_agg(item || jsonb_build_object(
        'id', coalesce((select o.id from public.course_options o where o.course_id = target and o.name = item->>'name'
          order by o.sort_order,o.id limit 1), gen_random_uuid()), 'groupChatLink','', 'entryCode',''
      ) order by pos) into defaults from jsonb_array_elements(p_options) with ordinality x(item,pos);
      revision := public.save_course_information(course.workspace_id,target,p_revision,'options',defaults);
    else raise exception 'Invalid section';
  end case;
  return jsonb_build_object('revision',revision,'rows',defaults);
end;
$$;
revoke all on function public.reset_course_information_section(uuid,uuid,uuid,integer,text,jsonb) from public, anon, authenticated;
grant execute on function public.reset_course_information_section(uuid,uuid,uuid,integer,text,jsonb) to service_role;

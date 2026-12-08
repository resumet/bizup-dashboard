create function public.request_youtube_appearances(p_course_id uuid, p_channels jsonb)
returns setof public.course_youtube_appearances
language plpgsql security invoker set search_path = '' as $$
declare
  channel jsonb;
  appearance public.course_youtube_appearances%rowtype;
  disabled boolean;
  last_sort smallint;
begin
  select appearance_not_required into disabled from public.course_youtube_settings
    where course_id = p_course_id for update;
  if not found or disabled then
    raise exception '이 강의는 출연을 신청할 수 없습니다.' using errcode = 'PT409';
  end if;
  select coalesce(max(sort_order), 0) into last_sort from public.course_youtube_appearances where course_id = p_course_id;
  for channel in select value from jsonb_array_elements(p_channels) loop
    begin
      select a.* into strict appearance from public.course_youtube_appearances a
        where a.course_id = p_course_id and (
          lower(regexp_replace(a.channel_name, '[[:space:]]', '', 'g')) in (select jsonb_array_elements_text(channel->'names'))
          or (channel->>'url' <> '' and a.channel_url = channel->>'url')
        ) for update;
      if appearance.request_status = 'confirmed' then
        raise exception '% 채널은 이미 출연이 확정되었습니다. 목록을 새로고침해 주세요.', appearance.channel_name using errcode = 'PT409';
      elsif appearance.request_status <> 'requested' then
        update public.course_youtube_appearances set request_status = 'requested', channel_name = channel->>'name',
          channel_url = coalesce(nullif(channel_url, ''), channel->>'url'),
          landing_utm = coalesce(nullif(landing_utm, ''), channel->>'utm'),
          filming_confirmed = false, filming_at = null, filming_date = null, upload_date = null,
          revision = revision + 1, updated_at = clock_timestamp()
          where id = appearance.id returning * into appearance;
      end if;
    exception
      when no_data_found then
        insert into public.course_youtube_appearances(course_id, channel_name, channel_url, landing_utm, request_status, sort_order, created_at, revision)
          values(p_course_id, channel->>'name', channel->>'url', channel->>'utm', 'requested', last_sort, clock_timestamp(), 1)
          returning * into appearance;
      when too_many_rows then
        raise exception '% 채널이 목록에 여러 번 등록되어 있습니다. 해당 행에서 출연여부를 변경해 주세요.', channel->>'name' using errcode = 'PT409';
    end;
    return next appearance;
  end loop;
end;
$$;
revoke all on function public.request_youtube_appearances(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.request_youtube_appearances(uuid, jsonb) to service_role;
notify pgrst, 'reload schema';

create index if not exists search_youtube_workspace_video on public.youtube_channel_videos(workspace_id,video_id);

create or replace function search_private.operational_hits(ws uuid, query text, types text[], max_hits integer)
returns table(source_type text, source_id text, title text, snippet text, url text, score integer)
language sql stable security invoker set search_path = '' as $$
  with q as (
    select case when query ~ '^[0-9]{1,3}(,[0-9]{3})+원?$' then regexp_replace(query,'[^0-9]','','g')
      else search_private.compact(query) end term
  ), operations(t,id,heading,detail,path,keywords) as (
    select 'schedule','draft:'||d.id,d.topic,
      concat_ws(' · ','예비 강의',nullif(d.instructor_name,''),d.scheduled_date),
      '/services/course-schedule-planner?draft='||d.id,
      search_private.compact(search_private.plain(concat_ws(' ','예비 강의',d.topic,d.instructor_name,d.memo,d.scheduled_date)))
    from public.course_schedule_drafts d where d.workspace_id=ws and (types is null or 'schedule'=any(types))
    union all
    select 'course_info','wbs:'||w.course_id||':'||(case when a->>'id' ~ '^[A-Za-z0-9_-]{1,120}$' then a->>'id' else '#'||n end),a->>'title',
      concat_ws(' · ',c.name,nullif(a->>'owner',''),nullif(a->>'dueDate','')),
      '/services/course-wbs?courseId='||c.id||(case when a->>'id' ~ '^[A-Za-z0-9_-]{1,120}$' then '&task='||(a->>'id') else '' end),
      search_private.compact(search_private.plain(concat_ws(' ','WBS',a->>'title',a->>'owner',a->>'stakeholders',
        a->>'description',a->>'startDate',a->>'dueDate',c.name,c.instructor_name)))
    from public.course_wbs w join public.courses c on c.id=w.course_id and c.workspace_id=w.workspace_id
      cross join lateral jsonb_array_elements(w.items) with ordinality x(a,n)
    where w.workspace_id=ws and nullif(a->>'title','') is not null and (types is null or 'course_info'=any(types))
    union all
    select 'document',k.kind||':'||k.parent_id,k.title,
      case k.kind when 'trip' then concat_ws(' · ','출장보고서',t.author_name)
        else concat_ws(' · ','계약서',d.instructor_name) end,
      case k.kind when 'trip' then '/services/business-trip-reports/'||k.parent_id else '/services/contracts/'||k.parent_id end,
      k.keywords
    from search_private.chunks k
      left join public.business_trip_reports t on k.kind='trip' and t.id=k.parent_id and t.workspace_id=ws
      left join public.instructor_contracts d on k.kind='contract' and d.id=k.parent_id and d.workspace_id=ws
    where k.workspace_id=ws and k.kind in ('contract','trip') and (t.id is not null or d.id is not null)
      and (types is null or 'document'=any(types))
    union all
    select 'course_info','youtube-channel:'||y.channel_id,y.channel->>'name',
      concat_ws(' · ','유튜브 채널',nullif(y.alias,'')),
      '/services/youtube-channels?channel='||y.channel_id,
      search_private.compact(search_private.plain(concat_ws(' ','유튜브 채널',y.channel->>'name',y.alias)))
    from public.youtube_analyzed_channels y
    where y.workspace_id=ws and not y.excluded_from_updates and y.channel_id ~ '^[A-Za-z0-9_-]{1,128}$'
      and nullif(btrim(y.channel->>'name'),'') is not null and (types is null or 'course_info'=any(types))
    union all
    select 'course_info','live-video:'||v.id,v.name,concat_ws(' · ','라이브 영상',c.name),
      '/services/youtube-management/'||c.id||'#live-video-'||v.id,
      search_private.compact(search_private.plain(concat_ws(' ','라이브 영상',v.name,v.note,c.name,c.instructor_name)))
    from public.course_live_videos v join public.courses c on c.id=v.course_id
    where c.workspace_id=ws and nullif(btrim(v.name),'') is not null and (types is null or 'course_info'=any(types))
    union all
    select 'course_info','appearance-video:'||a.id,v.data->>'title',
      concat_ws(' · ','출연 영상',a.channel_name,c.name),
      '/services/youtube-management/'||c.id||'#appearance-'||a.id,
      search_private.compact(search_private.plain(v.data->>'title'))
    from public.course_youtube_appearances a join public.courses c on c.id=a.course_id
      join public.youtube_channel_videos v on v.workspace_id=c.workspace_id
        and v.video_id=substring(a.video_url from
          '^https?://(?:(?:www\.|m\.)?youtube\.com/(?:watch\?(?:[^#[:space:]]*&)?v=|(?:live|shorts|embed)/)|(?:www\.)?youtu\.be/)([A-Za-z0-9_-]{11})(?:$|[?&#/])')
      join public.youtube_analyzed_channels y on y.workspace_id=v.workspace_id and y.channel_id=v.channel_id
    where c.workspace_id=ws and not y.excluded_from_updates and nullif(btrim(v.data->>'title'),'') is not null
      and (types is null or 'course_info'=any(types))
  ), hits as (
    select t,id,heading,detail,path,case when lower(btrim(heading))=lower(btrim(query)) then 110
      when search_private.compact(heading)=term then 105 when strpos(search_private.compact(heading),term)>0 then 85 else 65 end priority
    from operations cross join q where term<>'' and keywords like search_private.like_fragment(term)
  )
  select distinct t,id,heading,detail,path,priority from hits order by priority desc,heading,id limit max_hits
$$;

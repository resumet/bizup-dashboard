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
    select 'teacher','intake:'||i.id,search_private.plain(i.title),
      concat_ws(' · ','강사 정보 입력서',nullif(c.name,'')),
      '/services/instructor-intakes/'||i.id,
      search_private.compact(search_private.plain(concat_ws(' ','강사 정보 입력서 프로필',i.title,
        i.answers->>'realName',i.answers->>'nickname',i.answers->>'phone',regexp_replace(i.answers->>'phone','[^0-9]','','g'),
        i.answers->>'email',c.name,c.instructor_name,search_private.intake_profile_text(i.answers))))
    from public.instructor_intakes i left join public.courses c on c.id=i.course_id and c.workspace_id=i.workspace_id
    where i.workspace_id=ws and (types is null or 'teacher'=any(types))
    union all
    select 'document','phrase:'||p.id,search_private.plain(p.title),'공통문구',
      '/services/tools/links/phrases/'||p.id,
      search_private.compact(search_private.plain('공통문구 '||p.title||' '||p.body))
    from public.course_phrase_templates p where p.workspace_id=ws and (types is null or 'document'=any(types))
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

create or replace function public.search_embedding_mask_names(p_workspace uuid, p_text text)
returns text[] language sql stable security invoker set search_path='' as $$
  with input as materialized (
    select search_private.embedding_name_key(p_text) needle
  ), prefixes(prefix) as (
    -- A matching name's first one or two normalized characters must occur
    -- consecutively in the normalized query. Include empty normalized names.
    select ''::text
    union
    select substr(i.needle,pos,n)
    from input i cross join lateral generate_series(1,char_length(i.needle)) pos
      cross join (values(1),(2)) lengths(n)
  ), names(name) as (
    select n from public.courses c cross join lateral unnest(array[c.instructor_name,c.instructor_nickname]) n
      where c.workspace_id=p_workspace
    union all select n from public.instructor_directory_profiles p
      cross join lateral unnest(array[p.name,p.instructor_key]) n where p.workspace_id=p_workspace
    union all select n from public.instructor_intakes i cross join lateral unnest(search_private.intake_profile_names(i.answers)) n
      where i.workspace_id=p_workspace
    union all select person->>'name' from jsonb_array_elements(public.personnel_directory(p_workspace)) person
    union all select k.title from search_private.chunks k
      where p_text is null and k.workspace_id=p_workspace and k.kind='free'
    union all select k.title from search_private.chunks k
      where p_text is not null and k.workspace_id=p_workspace and k.kind='free'
        and left(search_private.embedding_name_key(k.title),2) = any(array(select prefix from prefixes))
    union all select n from public.course_jobs j join public.job_enrollments e on e.job_id=j.id and e.version=j.latest_version
      cross join lateral unnest(array[e.normalized_values->>'customerName',e.normalized_values->>'studentName',
        case when search_private.uses_refund_snapshot(e.normalized_values) then e.normalized_values->>'refundStudentName' end]) n
      where j.workspace_id=p_workspace
  ), distinct_names as materialized (
    select distinct btrim(name) name from names where nullif(btrim(name),'') is not null
  )
  select coalesce(array_agg(name order by name),'{}'::text[]) from distinct_names
  where p_text is null or strpos((select needle from input),search_private.embedding_name_key(name))>0;
$$;

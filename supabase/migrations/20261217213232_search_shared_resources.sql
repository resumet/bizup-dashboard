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

create or replace function public.run_dashboard_search(p_user uuid, p_workspace uuid, p_query text, p_types text[], p_limit int, p_links jsonb)
returns jsonb language plpgsql volatile security invoker set search_path = '' as $$
declare ws uuid; viewer_role text; hits jsonb;
begin
  select m.workspace_id,m.role::text into ws,viewer_role
  from public.workspace_members m join public.workspaces w on w.id=m.workspace_id
  where m.user_id=p_user and (case when p_workspace is null then w.is_primary else w.id=p_workspace end);
  if ws is null or viewer_role not in ('user','viewer','operator','admin','super_admin') then
    return jsonb_build_object('status',403);
  end if;
  if length(btrim(p_query))>150 or p_limit not between 1 and 100 then return jsonb_build_object('status',400); end if;
  if nullif(btrim(p_query),'') is null or cardinality(p_types)=0 then hits:='[]';
  else
    if not public.consume_dashboard_search_request(p_user) then return jsonb_build_object('status',429); end if;
    if search_private.compact(p_query) ~ '^환불(자|인원|수강생)?(수)?(가|이)?(가장)?많은강의(순위|목록)?(보여줘|알려줘)?[?？]?$' then
      if p_types is null or 'course'=any(p_types) then hits := search_private.refund_ranking(ws,p_limit);
      else hits := '[]'; end if;
      return jsonb_build_object('status',200,'workspace_id',ws,'role',viewer_role,'results',hits,'result_mode','refund_ranking');
    end if;
    with intents as (
      select col,label,subject,cohort
      from jsonb_to_recordset(p_links) i(col text,label text,subject text,cohort text)
      where (p_types is null or 'link'=any(p_types)) and nullif(subject,'') is not null
    ), link_rows as (
      select 'link'::text source_type,c.id||':'||i.col source_id,c.name||' · '||l.label title,
        concat_ws(' · ',nullif(c.instructor_name,''),nullif(regexp_replace(c.cohort,'기$',''),'')||'기',
          case when not l.registered then '링크 미등록' end) snippet,
        '/services/course-operations/'||c.id||'#'||l.anchor url,95 score,
        (c.free_webinar_at at time zone 'Asia/Seoul')::date-(now() at time zone 'Asia/Seoul')::date days
      from intents i join public.courses c on c.workspace_id=ws
      join lateral search_private.course_link_fields(c) l on l.col=i.col and l.col not like 'custom:%'
      where (nullif(i.cohort,'') is null or regexp_replace(c.cohort,'기$','')||'기'=i.cohort)
        and exists(select from unnest(array[c.name,c.instructor_name,c.instructor_nickname]) n
          where strpos(search_private.compact(n),search_private.compact(i.subject))>0)
    ), combined as (
      select to_jsonb(l)-'days' hit,1 batch,row_number() over(order by
        case when days>=0 then 0 when days<0 then 1 else 2 end,abs(days),source_id) pos from link_rows l
      union all
      select to_jsonb(k)-'ordinality',2,ordinality
      from public.search_dashboard_keywords(p_user,ws,p_query,p_types,p_limit) with ordinality k
      union all
      select to_jsonb(o)-'ordinality',3,ordinality
      from search_private.operational_hits(ws,p_query,p_types,p_limit) with ordinality o
    ), unique_hits as (
      select distinct on (hit->>'source_type',hit->>'source_id') hit,batch,pos
      from combined order by hit->>'source_type',hit->>'source_id',(hit->>'score')::int desc,batch,pos
    ), ranked as (
      select * from unique_hits order by (hit->>'score')::int desc,batch,pos limit p_limit
    )
    select coalesce(jsonb_agg(hit order by (hit->>'score')::int desc,batch,pos),'[]') into hits from ranked;
  end if;
  return jsonb_build_object('status',200,'workspace_id',ws,'role',viewer_role,'results',hits)
    || case when nullif(btrim(p_query),'') is not null and (p_types is null or 'link'=any(p_types)) then
      jsonb_build_object('common_link_revision', coalesce((
        select o.id::text||':'||o.updated_at::text from storage.objects o
        where o.bucket_id='admin-settings' and o.name='common-links.json'
      ), 'default'))
    else '{}'::jsonb end;
end;
$$;

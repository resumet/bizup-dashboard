-- Search the saved draft, never a recipient-rendered message or delivery log.
create function search_private.webinar_search_text(raw text) returns text
language sql immutable parallel safe set search_path='' as $$
  with content as (select search_private.plain(normalize(coalesce(raw,''),NFKC)) body),
  links as (select regexp_replace(body,'([a-z][a-z0-9+.-]*://|([[:alnum:]-]+\.)+[a-z]{2,}/)[^[:space:]<>"]+',' ','gi') body from content),
  codes as (select regexp_replace(body,
    '(입장[[:space:]]*(코드|번호)|인증[[:space:]]*(코드|번호)|비밀[[:space:]]*번호|비번|pass(word|code)|entry[[:space:]]*code|access[_ -]?token|api[_ -]?key)(은|는|이|가)?[[:space:]:=#"'']*[^[:space:],;&<>]+',
    ' ','gi') body from links),
  emails as (select regexp_replace(body,'[[:alnum:]._%+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,}',' ','gi') body from codes),
  identifiers as (select regexp_replace(body,
    '(계좌[[:space:]]*(번호)?|account[[:space:]]*(number|no)?)[[:space:]:=#]*[0-9][0-9 -]{5,}[0-9]',' ','gi') body from emails),
  domains as (select regexp_replace(body,'([[:alnum:]-]+\.)+[a-z]{2,}([/?#][^[:space:]<>"]*)?',' ','gi') body from identifiers)
  select btrim(regexp_replace(regexp_replace(body,'(\+?82[-. ()]*0?|0)[0-9]{1,2}[-. ()]*[0-9]{3,4}[-. ()]*[0-9]{4}',' ','g'),
    '[[:space:]]+',' ','g')) from domains;
$$;
revoke all on function search_private.webinar_search_text(text) from public,anon,authenticated;
grant execute on function search_private.webinar_search_text(text) to service_role;

create view search_private.webinar_draft_search with (security_invoker=true) as
  with sessions(key,label,moments) as (values
    ('webinar','무료웨비나',array['six','hour','ten','start','half','later','last','end']),
    ('encore1','앵콜 1차',array['morning','hour','ten','start','half','later','end']),
    ('encore2','앵콜 2차',array['hour','ten','start','half','end'])
  ), moments(key,label) as (values ('six','6시간 전'),('morning','당일 오전 10시'),('hour','1시간 전'),
    ('ten','10분 전'),('start','시작 직후'),('half','30분 후'),('later','1시간 후'),('last','2시간 30분 후'),('end','종료 직후')),
  drafts(course_id,item,label,path,body) as (
    select d.course_id,'message:'||d.slot||':'||d.channel,
      concat_ws(' ',s.label,m.label,case d.channel when 'text' then '문자' else '알림톡' end),
      '?slot='||d.slot||'&channel='||d.channel,
      search_private.webinar_search_text(coalesce(d.text_body,concat_ws(' ',t.name,p.body)))
    from public.webinar_message_drafts d join public.courses c on c.id=d.course_id
    join sessions s on s.key=split_part(d.slot,'.',1)
    join moments m on m.key=any(s.moments) and d.slot=s.key||'.'||m.key
    left join public.message_templates t on t.id=d.template_id and
      (t.workspace_id=c.workspace_id or (t.workspace_id is null and t.is_system))
      and (d.channel='text' and t.send_type in ('sms','lms','at','ai') or d.channel='talk' and t.send_type in ('at','ai'))
    left join public.message_template_previews p on p.template_id=t.id and p.workspace_id=c.workspace_id
    where d.channel in ('text','talk') and (d.channel='text' and d.text_body is not null or t.id is not null)
    union all select w.course_id,'warmup:'||w.days_before,
      (case when w.days_before=0 then 'D-Day' else 'D-'||w.days_before||'일' end)||' 단톡방 예열 메시지',
      '?warmup='||w.days_before,search_private.webinar_search_text(w.body)
    from public.webinar_chat_warmups w where w.days_before between 0 and 5
  )
  select c.workspace_id,'webinar-draft:'||c.id||':'||d.item id,c.name||' · '||d.label title,d.label snippet,
    '/services/course-operations/'||c.id||'/webinar-messages'||d.path url,
    search_private.compact(concat_ws(' ',c.name,c.instructor_name,d.label,d.body)) keywords
  from drafts d join public.courses c on c.id=d.course_id where d.body<>'';
revoke all on search_private.webinar_draft_search from public,anon,authenticated;
grant select on search_private.webinar_draft_search to service_role;

create or replace function search_private.operational_hits(ws uuid, query text, types text[], max_hits integer)
returns table(source_type text, source_id text, title text, snippet text, url text, score integer)
language plpgsql stable security invoker set search_path = '' set plan_cache_mode = 'force_custom_plan' as $$
begin
  return query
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
    union all
    select 'document',d.id,d.title,d.snippet,d.url,d.keywords from search_private.webinar_draft_search d
      where d.workspace_id=ws and (types is null or 'document'=any(types))
  ), hits as (
    select t,id,heading,detail,path,case when lower(btrim(heading))=lower(btrim(query)) then 110
      when search_private.compact(heading)=term then 105 when strpos(search_private.compact(heading),term)>0 then 85 else 65 end priority
    from operations cross join q where term<>'' and (case when char_length(term)<3 then strpos(keywords,term)>0
      else keywords like search_private.like_fragment(term) end)
  )
  select distinct t,id,heading,detail,path,priority from hits order by priority desc,heading,id limit max_hits;
end;
$$;

notify pgrst,'reload schema';

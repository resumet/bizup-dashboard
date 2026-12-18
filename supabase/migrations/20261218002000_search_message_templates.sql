-- An opaque destination supports arbitrary provider IDs without putting codes or private text in a URL.
create function search_private.message_template_hits(ws uuid,query text,max_hits int)
returns table(source_type text,source_id text,title text,snippet text,url text,score int)
language sql stable security invoker set search_path='' as $$
  with terms as (
    select lower(btrim(normalize(query,NFKC))) phrase,
      regexp_split_to_array(lower(btrim(normalize(query,NFKC))),'[[:space:]]+') tokens
  ), templates as materialized (
    select encode(sha256(convert_to(t.id,'UTF8')),'hex') token, search_private.webinar_search_text(t.name) heading,
      case lower(btrim(t.send_type)) when 'sms' then '문자 SMS' when 'lms' then '문자 LMS'
        when 'ai' then '알림톡' when 'at' then '알림톡' else '기타' end channel,
      case when t.is_system then '기본 템플릿' else '등록 템플릿' end category,
      search_private.webinar_search_text(concat_ws(' '||chr(31)||' ',t.template_code,t.send_type,t.applicant_variable,t.course_variable,
        (select string_agg(v#>>'{}',' ') from jsonb_array_elements(case when jsonb_typeof(t.variable_names)='array' then t.variable_names else '[]' end) v where jsonb_typeof(v)='string'),
        p.body)) words
    from public.message_templates t left join public.message_template_previews p on p.template_id=t.id and p.workspace_id=ws
    where ws is not null and (t.workspace_id is null or t.workspace_id=ws)
  ), hits as (
    select t.*,case when lower(t.heading)=q.phrase then 110 when search_private.compact(t.heading)=search_private.compact(q.phrase) then 105
      when strpos(search_private.compact(t.heading),search_private.compact(q.phrase))>0 then 85 else 65 end priority
    from templates t cross join terms q
    cross join lateral (select search_private.compact(concat_ws(chr(31),'메시지 템플릿',t.heading,t.channel,t.category,t.words)) keywords) k
    where length(q.phrase) between 1 and 150 and max_hits between 1 and 100
      and not exists(select from unnest(q.tokens) term where strpos(k.keywords,term)=0)
  )
  select 'template'::text,'template:'||token,coalesce(nullif(heading,''),'메시지 템플릿'),concat_ws(' · ',channel,category),
    '/services/message-automation/templates?template='||token||'&workspace='||ws||'#selected-template-preview',priority
    from hits order by priority desc,heading,token limit greatest(0,least(max_hits,100));
$$;
revoke all on function search_private.message_template_hits(uuid,text,int) from public,anon,authenticated;
grant execute on function search_private.message_template_hits(uuid,text,int) to service_role;

create or replace function public.run_dashboard_search(p_user uuid, p_workspace uuid, p_query text, p_types text[], p_limit int, p_links jsonb)
returns jsonb language plpgsql volatile security invoker set search_path = '' as $$
declare ws uuid; viewer_role text; hits jsonb; link_revision text; link_state jsonb:='{}'; template_hits jsonb:='[]';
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
    if p_types is null or 'template'=any(p_types) then
      select coalesce(jsonb_agg(to_jsonb(h)-'ordinality' order by h.ordinality),'[]') into template_hits
        from search_private.message_template_hits(ws,p_query,p_limit) with ordinality h;
      if p_types <@ array['template']::text[] then
        return jsonb_build_object('status',200,'workspace_id',ws,'role',viewer_role,'results','[]'::jsonb,'template_hits',template_hits);
      end if;
    end if;
    if p_types <@ array['ad']::text[] then
      select coalesce(jsonb_agg(to_jsonb(a)-'ordinality' order by ordinality),'[]') into hits
        from search_private.daily_ad_hits(ws,p_query,p_limit) with ordinality a;
      return jsonb_build_object('status',200,'workspace_id',ws,'role',viewer_role,'results',hits);
    end if;
    with intents as (
      select col,label,subject,cohort
      from jsonb_to_recordset(p_links) i(col text,label text,subject text,cohort text)
      where (p_types is null or 'link'=any(p_types)) and subject is not null
    ), link_rows as (
      select 'link'::text source_type,c.id||':'||i.col source_id,c.name||' · '||l.label title,
        concat_ws(' · ',nullif(c.instructor_name,''),nullif(regexp_replace(c.cohort,'기$',''),'')||'기',
          case when not l.registered then '링크 미등록' end) snippet,
        '/services/course-operations/'||c.id||'#'||l.anchor url,95 score,
        (c.free_webinar_at at time zone 'Asia/Seoul')::date-(now() at time zone 'Asia/Seoul')::date days
      from intents i join public.courses c on c.workspace_id=ws
      join lateral search_private.course_link_fields(c) l on l.col=i.col and l.col not like 'custom:%'
      where (nullif(i.cohort,'') is null or regexp_replace(c.cohort,'기$','')||'기'=i.cohort)
        and ((i.subject='' and l.registered) or (i.subject<>'' and exists(select from unnest(array[c.name,c.instructor_name,c.instructor_nickname]) n
          where strpos(search_private.compact(n),search_private.compact(i.subject))>0)))
    ), combined as (
      select to_jsonb(l)-'days' hit,1 batch,row_number() over(order by
        case when days>=0 then 0 when days<0 then 1 else 2 end,abs(days),source_id) pos from link_rows l
      union all
      select to_jsonb(k)-'ordinality',2,ordinality
      from public.search_dashboard_keywords(p_user,ws,p_query,p_types,p_limit) with ordinality k
      union all
      select to_jsonb(o)-'ordinality',3,ordinality
      from search_private.operational_hits(ws,p_query,p_types,p_limit) with ordinality o
      union all
      select to_jsonb(a)-'ordinality',4,ordinality
      from search_private.daily_ad_hits(ws,p_query,p_limit) with ordinality a
      where p_types is null or 'ad'=any(p_types)
      union all
      select to_jsonb(s)-'ordinality',5,ordinality
      from search_private.student_roster_hits(ws,p_query,p_limit) with ordinality s
      where p_types is null or 'student'=any(p_types)
    ), unique_hits as (
      select distinct on (hit->>'source_type',hit->>'source_id') hit,batch,pos
      from combined order by hit->>'source_type',hit->>'source_id',(hit->>'score')::int desc,batch,pos
    ), ranked as (
      select * from unique_hits order by (hit->>'score')::int desc,batch,pos limit p_limit
    )
    select coalesce(jsonb_agg(hit order by (hit->>'score')::int desc,batch,pos),'[]') into hits from ranked;
  end if;
  if nullif(btrim(p_query),'') is not null and (p_types is null or 'link'=any(p_types)) then
    link_revision:=search_private.common_link_revision();
    link_state:=jsonb_build_object('common_link_revision',link_revision)||coalesce((
      select jsonb_build_object('common_link_entries',entries) from search_private.common_link_catalog
      where singleton and revision=link_revision),'{}'::jsonb);
  end if;
  return jsonb_build_object('status',200,'workspace_id',ws,'role',viewer_role,'results',hits,'template_hits',template_hits)||link_state;
end;
$$;

notify pgrst,'reload schema';

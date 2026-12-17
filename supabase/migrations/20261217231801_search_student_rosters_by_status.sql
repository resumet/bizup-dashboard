-- Exact course/status lookups use the same eligible member set as vector
-- results and remain available with no embedding service configured.
create function search_private.student_roster_hits(ws uuid,query text,max_hits int)
returns table(source_type text,source_id text,title text,snippet text,url text,score int)
language plpgsql stable security invoker set search_path='' set plan_cache_mode='force_custom_plan' as $$
declare phrase text; category text; subject text; cohort_number text;
  status_terms constant text:='(부분환불자|부분환불수강생|환불자|무료수강생|무료신청자|무료강의신청자|유료수강생|유료결제자|결제자|일반수강생)';
begin
  if max_hits is null or max_hits not between 1 and 100 or length(btrim(query)) not between 1 and 150 then return; end if;
  phrase:=regexp_replace(lower(btrim(normalize(query,NFKC))),'[[:space:]]+',' ','g');
  -- Retain word boundaries inside the course name for instructor + course queries.
  phrase:=btrim(regexp_replace(phrase,'[[:space:]]*(명단|목록)?[[:space:]]*(보여줘|알려줘|찾아줘)?[?？]?$',''));
  phrase:=regexp_replace(phrase,'(무료|유료|부분|일반)[[:space:]]+(강의|수강생|신청자|환불자|결제자)','\1\2','g');
  phrase:=regexp_replace(phrase,'무료강의[[:space:]]+신청자','무료강의신청자','g');
  category:=substring(phrase from status_terms||'$');
  if category is not null then subject:=btrim(left(phrase,length(phrase)-length(category)));
  else
    category:=substring(phrase from '^'||status_terms);
    if category is null then return; end if;
    subject:=btrim(substr(phrase,length(category)+1));
  end if;
  cohort_number:=substring(subject from '([0-9]+)[[:space:]]*기$');
  if cohort_number is not null then subject:=btrim(regexp_replace(subject,'[0-9]+[[:space:]]*기$','')); end if;
  return query
    with candidates as materialized (
      select c.kind,c.source_id parent,(c.webinar at time zone 'Asia/Seoul')::date-(now() at time zone 'Asia/Seoul')::date days
        from search_private.student_contexts c
        where case when category in ('유료수강생','유료결제자','결제자') then c.kind in ('student_paid','student_partial')
          when category in ('부분환불자','부분환불수강생') then c.kind='student_partial'
          when category='환불자' then c.kind in ('student_refund','student_partial')
          when category='일반수강생' then c.kind='student_roster' else c.kind='student_free' end
        and c.workspace_id=ws and (cohort_number is null or regexp_replace(c.cohort,'기$','')=cohort_number)
        and not exists(select from regexp_split_to_table(subject,'[[:space:]]+') term
          where strpos(search_private.compact(concat_ws(' ',c.course_name,c.roster_name,c.instructor,c.nickname)),search_private.compact(term))=0)
        order by case when c.webinar is null then 2 when (c.webinar at time zone 'Asia/Seoul')::date>=(now() at time zone 'Asia/Seoul')::date then 0 else 1 end,
          abs((c.webinar at time zone 'Asia/Seoul')::date-(now() at time zone 'Asia/Seoul')::date),c.source_id,c.kind limit max_hits
    )
    select 'student'::text,m.source_id,m.title,m.snippet,m.url,82 from candidates g
      cross join lateral search_private.student_context_members(ws,g.kind,g.parent,max_hits) with ordinality m
      order by case when days>=0 then 0 when days<0 then 1 else 2 end,abs(days),g.parent,g.kind,m.ordinality limit max_hits;
end;
$$;
revoke all on function search_private.student_roster_hits(uuid,text,int) from public,anon,authenticated;
grant execute on function search_private.student_roster_hits(uuid,text,int) to service_role;

create or replace function public.run_dashboard_search(p_user uuid, p_workspace uuid, p_query text, p_types text[], p_limit int, p_links jsonb)
returns jsonb language plpgsql volatile security invoker set search_path = '' as $$
declare ws uuid; viewer_role text; hits jsonb; link_revision text; link_state jsonb:='{}';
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
  return jsonb_build_object('status',200,'workspace_id',ws,'role',viewer_role,'results',hits)||link_state;
end;
$$;

notify pgrst,'reload schema';

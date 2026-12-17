-- Mirror the internal and external dashboard readers. Only completed Seoul
-- calendar days appear in their daily metrics. Organic values belong to both
-- a specific date row and a channel on the same dashboard.
create view search_private.daily_ad_metrics with(security_invoker=true) as
  with eligible as (
    select d.workspace_id,d.id,d.service_scope,
      case when d.service_scope='bizup' then coalesce(nullif(c.name,''),'내부 광고')
        else coalesce(nullif(p.course_name,''),'외부 광고') end dashboard_name,
      case when d.service_scope='bizup' then c.instructor_name else p.instructor_name end instructor,
      case when d.service_scope='bizup' then c.cohort else p.cohort end cohort
    from public.ad_performance_dashboards d
      left join public.courses c on c.id=d.course_id and c.workspace_id=d.workspace_id
      left join public.external_marketing_projects p on p.dashboard_id=d.id and p.workspace_id=d.workspace_id
    where (d.course_id is null or c.id is not null)
      and (d.service_scope='bizup' or (d.service_scope='external_marketing' and p.dashboard_id is not null))
  )
  select e.*,m.metric_date,media.*
  from eligible e join public.ad_performance_dashboard_metrics m on m.dashboard_id=e.id
  cross join lateral (
    values ('google','구글',m.google_spend,m.google_impressions,m.google_clicks,m.google_ad_leads,m.google_landing_leads),
      ('meta','메타',m.meta_spend,m.meta_impressions,m.meta_clicks,m.meta_ad_leads,m.meta_landing_leads)
    union all
    select ch.id::text,ch.name,null,null,null,null,v.lead_count
    from public.ad_performance_organic_metric_values v join public.ad_performance_organic_channels ch
      on ch.id=v.channel_id and ch.dashboard_id=v.dashboard_id
    where v.dashboard_id=m.dashboard_id and v.metric_date=m.metric_date
  ) media(medium,medium_name,spend,impressions,clicks,ad_leads,landing_leads)
  where m.metric_date<(now() at time zone 'Asia/Seoul')::date;
revoke all on search_private.daily_ad_metrics from public,anon,authenticated;
grant select on search_private.daily_ad_metrics to service_role;

create function search_private.daily_ad_hits(ws uuid,query text,max_hits int)
returns table(source_type text,source_id text,title text,snippet text,url text,score int)
language sql stable security invoker set search_path='' as $$
  with terms as (
    select array_agg(search_private.compact(replace(t,',',''))) parts
      from regexp_split_to_table(btrim(query),'[[:space:]]+') t where t<>''
  ), rows as (
    select m.*,case service_scope when 'bizup' then '내부 광고' else '외부 광고' end scope_label,
      case medium when 'google' then '구글 Google' when 'meta' then '메타 Meta' else '오가닉 '||medium_name end media_terms
    from search_private.daily_ad_metrics m where workspace_id=ws
  ), candidates as (
    select r.*,search_private.compact(search_private.plain(concat_ws(' ',scope_label,'광고성과',case service_scope when 'bizup' then '비즈업 내부광고' else '외부마케팅대행 외부광고' end,dashboard_name,instructor,
      nullif(regexp_replace(cohort,'기$',''),'')||'기',metric_date,to_char(metric_date,'YYYY.MM.DD'),to_char(metric_date,'FMMM/FMDD'),
      to_char(metric_date,'YYYY년 FMMM월 FMDD일'),media_terms,
      case when spend is not null then concat('광고비 ',spend,'원 노출 ',impressions,'회 클릭 ',clicks,'회 광고 DB ',ad_leads,'명') end,
      case when spend is null then '오가닉 DB' else '랜딩 DB' end,landing_leads||'명'))) keywords
    from rows r
  )
  select 'ad','ad:'||id||':'||metric_date||':'||medium,
    dashboard_name||' · '||metric_date||' · '||medium_name,
    concat_ws(' · ',scope_label,case when spend is not null then '광고비 '||to_char(spend,'FM999,999,999,999,999,999,990')||'원' end,
      (case when spend is null then '오가닉 DB ' else '랜딩 DB ' end)||to_char(landing_leads,'FM999,999,999,999,990')||'명'),
    (case service_scope when 'bizup' then '/services/ad-performance/'||id||'?' else '/services/external-marketing/'||id||'?tab=performance&' end)
      ||'metricDate='||metric_date||'&medium='||medium,
    case when btrim(query)=metric_date::text then 85 else 65 end as score
  from candidates cross join terms
  where parts is not null and not exists(select from unnest(parts) term where not (case
    when term ~ '^[0-9]+원$' then coalesce(term=spend::text||'원',false)
    when term ~ '^[0-9]+명$' then term=landing_leads::text||'명' or coalesce(term=ad_leads::text||'명',false)
    when term ~ '^[0-9]+회$' then coalesce(term=impressions::text||'회' or term=clicks::text||'회',false)
    when term ~ '^[0-9]+$' then term=any(array_remove(array[spend::text,impressions::text,clicks::text,ad_leads::text,
      landing_leads::text,to_char(metric_date,'YYYY'),cohort],null)) or strpos(dashboard_name,term)>0
    else term<>'' and strpos(keywords,term)>0 end))
  order by score desc,metric_date desc,dashboard_name,medium_name,id,medium limit greatest(0,least(max_hits,100));
$$;
revoke all on function search_private.daily_ad_hits(uuid,text,int) from public,anon,authenticated;
grant execute on function search_private.daily_ad_hits(uuid,text,int) to service_role;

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

notify pgrst,'reload schema';

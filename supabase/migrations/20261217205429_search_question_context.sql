-- Fetch navigation context in the same request as the live authorization and keyword search.
create function public.run_dashboard_search_with_context(
  p_user uuid, p_workspace uuid, p_query text, p_types text[], p_limit int, p_links jsonb,
  p_subject text, p_cohort text, p_statuses text[], p_include_channels boolean, p_include_instructors boolean
) returns jsonb language plpgsql volatile security invoker set search_path = '' as $$
declare
  reply jsonb;
  ws uuid;
  context jsonb;
begin
  reply := public.run_dashboard_search(p_user,p_workspace,p_query,p_types,p_limit,p_links);
  if reply->>'status' <> '200' or reply ? 'result_mode' or nullif(btrim(p_query),'') is null then
    return reply;
  end if;
  ws := (reply->>'workspace_id')::uuid;

  with matched as materialized (
    select c.id,c.name,c.instructor_name,c.cohort,c.free_webinar_at,c.updated_at,
      (c.free_webinar_at at time zone 'Asia/Seoul')::date - (now() at time zone 'Asia/Seoul')::date as days
    from public.courses c
    where c.workspace_id=ws and c.status::text=any(p_statuses)
      and (nullif(p_cohort,'') is null or regexp_replace(btrim(c.cohort),'기$','')||'기'=p_cohort)
      and exists (select from unnest(array[c.name,c.instructor_name,c.instructor_nickname]) n
        where nullif(n,'') is not null and strpos(search_private.compact(n),search_private.compact(p_subject))>0)
  ), selected as (
    select m.*,row_number() over (order by case when days>=0 then 0 when days<0 then 1 else 2 end,
      abs(days),updated_at desc,id) pos from matched m
    order by pos limit 12
  )
  select jsonb_build_object('matched_courses',coalesce((
    select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'instructor_name',s.instructor_name,
      'cohort',s.cohort,'free_webinar_at',s.free_webinar_at,'channels',
      case when p_include_channels then coalesce((
        select jsonb_agg(jsonb_build_object('channel_name',a.channel_name,'request_status',a.request_status)
          order by a.sort_order,a.id) from public.course_youtube_appearances a
        where a.course_id=s.id and nullif(a.channel_name,'') is not null
      ),'[]') else '[]'::jsonb end) order by s.pos) from selected s
  ),'[]'),'matched_instructors',case when p_include_instructors then coalesce((
    select jsonb_agg(distinct instructor_name order by instructor_name) from matched where nullif(instructor_name,'') is not null
  ),'[]') else '[]'::jsonb end) into context;
  return reply || context;
end;
$$;
revoke all on function public.run_dashboard_search_with_context(uuid,uuid,text,text[],integer,jsonb,text,text,text[],boolean,boolean)
  from public,anon,authenticated;
grant execute on function public.run_dashboard_search_with_context(uuid,uuid,text,text[],integer,jsonb,text,text,text[],boolean,boolean)
  to service_role;

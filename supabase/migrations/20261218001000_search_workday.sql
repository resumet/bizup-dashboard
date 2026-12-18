-- The board and its search results share one employee roster and the same Seoul workday.
create function search_private.workday_people(actor uuid,ws uuid,super_admin_email text)
returns table(id uuid,name text) language sql stable security definer set search_path='' as $$
  with allowed as materialized (
    select 1 from public.workspace_members m join auth.users u on u.id=m.user_id
    where m.workspace_id=ws and m.user_id=actor and m.role::text in ('user','viewer','operator','admin','super_admin')
      and (u.raw_app_meta_data->'account_disabled') is distinct from 'true'::jsonb
      and (u.banned_until is null or u.banned_until<=now()) and public.personnel_access(ws,actor)
  ), staff as (
    select u.id,u.created_at,lower(btrim(u.email))=super_admin_email as special,u.email_confirmed_at,
      (u.raw_app_meta_data->'account_disabled') is distinct from 'true'::jsonb
        and (u.banned_until is null or u.banned_until<=now()) as enabled,
      case when jsonb_typeof(u.raw_user_meta_data->'display_name')='string'
        then btrim(u.raw_user_meta_data->>'display_name') end as saved
    from allowed cross join public.workspace_members m join auth.users u on u.id=m.user_id where m.workspace_id=ws
  ), numbered as (
    select s.*,count(*) filter(where s.special is not true) over(order by s.created_at,s.id) as n from staff s
  ), directory as materialized (
    select p.* from allowed cross join lateral jsonb_to_recordset(public.personnel_directory(ws)) p(user_id uuid,name text,active boolean)
  )
  select s.id,coalesce(d.name,case when length(s.saved) between 1 and 30 then s.saved end,
    case when s.special then '최고관리자' else '사용자'||s.n end)
  from numbered s left join directory d on d.user_id=s.id
  where s.enabled and s.email_confirmed_at is not null and d.active is not false;
$$;
revoke all on function search_private.workday_people(uuid,uuid,text) from public,anon,authenticated;
grant execute on function search_private.workday_people(uuid,uuid,text) to service_role;

create view search_private.current_work_tasks with (security_invoker=true) as
  select t.id,t.workspace_id,t.title,t.description,t.planned_date,t.status,t.creator_id,t.assignee_id,
    t.completed_at,t.created_at,t.updated_at from public.work_tasks t
  where t.task_kind='daily' and t.planned_date<=(now() at time zone 'Asia/Seoul')::date
    and (t.status='open' or (t.status='done' and (t.completed_at at time zone 'Asia/Seoul')::date=(now() at time zone 'Asia/Seoul')::date));
create view search_private.current_work_reports with (security_invoker=true) as
  select r.workspace_id,r.user_id,r.work_date,r.content,r.created_at,r.updated_at from public.work_daily_reports r
  where r.work_date=(now() at time zone 'Asia/Seoul')::date;
revoke all on search_private.current_work_tasks,search_private.current_work_reports from public,anon,authenticated;
grant select on search_private.current_work_tasks,search_private.current_work_reports to service_role;

create function public.read_workday_board(p_user uuid,p_workspace uuid,p_super_admin_email text)
returns jsonb language sql stable security invoker set search_path='' as $$
  with people as materialized (select * from search_private.workday_people(p_user,p_workspace,p_super_admin_email))
  select jsonb_build_object('today',(now() at time zone 'Asia/Seoul')::date,
    'people',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'active',true) order by p.id) from people p),'[]'),
    'tasks',coalesce((select jsonb_agg(to_jsonb(t)-'workspace_id' order by t.status,t.planned_date,t.created_at desc,t.id)
      from search_private.current_work_tasks t join people p on p.id=t.assignee_id where t.workspace_id=p_workspace),'[]'),
    'reports',coalesce((select jsonb_agg(to_jsonb(r) order by r.user_id)
      from search_private.current_work_reports r join people p on p.id=r.user_id where r.workspace_id=p_workspace),'[]'));
$$;
revoke all on function public.read_workday_board(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.read_workday_board(uuid,uuid,text) to service_role;

create function public.search_workday_records(p_user uuid,p_workspace uuid,p_super_admin_email text,p_query text,p_limit int)
returns table(source_type text,source_id text,title text,snippet text,url text,score int)
language plpgsql stable security invoker set search_path='' as $$
declare phrase text; terms text[];
begin
  if p_query is null or length(btrim(p_query)) not between 1 and 150 or p_limit is null or p_limit not between 1 and 100 then return; end if;
  phrase:=lower(btrim(normalize(p_query,NFKC)));
  terms:=regexp_split_to_array(phrase,'[[:space:]]+');
  return query
    with people as materialized (select * from search_private.workday_people(p_user,p_workspace,p_super_admin_email)),
    records(key,heading,owner,work_date,category,body,path) as (
      select 'work-task:'||t.id,search_private.webinar_search_text(t.title),search_private.webinar_search_text(p.name),
        t.planned_date,case when t.status='done' then '완료' when t.planned_date<(now() at time zone 'Asia/Seoul')::date then '이월 · 진행 중' else '진행 중' end,
        search_private.webinar_search_text(t.description),'/hr?task='||t.id||'#work-task-'||t.id
      from search_private.current_work_tasks t join people p on p.id=t.assignee_id where t.workspace_id=p_workspace
      union all
      select 'work-report:'||r.user_id||':'||r.work_date,search_private.webinar_search_text(p.name)||' 업무보고',
        search_private.webinar_search_text(p.name),r.work_date,'업무보고',search_private.webinar_search_text(r.content),
        '/hr?report='||r.user_id||'&date='||r.work_date||'#work-report-'||r.user_id
      from search_private.current_work_reports r join people p on p.id=r.user_id
      where r.workspace_id=p_workspace and nullif(btrim(r.content),'') is not null
    ), hits as (
      select r.*,case when lower(r.heading)=phrase then 110 when search_private.compact(r.heading)=search_private.compact(phrase) then 105
        when strpos(search_private.compact(r.heading),search_private.compact(phrase))>0 then 85 else 65 end priority
      from records r cross join lateral (
        select search_private.compact(concat_ws(chr(31),'업무일지',case when r.key like 'work-task:%' then '일일 업무' end,
          r.heading,r.owner,r.work_date,r.category,r.body)) keywords) k
      where not exists(select from unnest(terms) term where strpos(k.keywords,term)=0)
    )
    select 'workday'::text,h.key,coalesce(nullif(h.heading,''),'일일 업무'),concat_ws(' · ',h.work_date,h.owner,h.category),h.path,h.priority
    from hits h order by h.priority desc,h.work_date desc,h.heading,h.key limit p_limit;
end;
$$;
revoke all on function public.search_workday_records(uuid,uuid,text,text,int) from public,anon,authenticated;
grant execute on function public.search_workday_records(uuid,uuid,text,text,int) to service_role;
notify pgrst,'reload schema';

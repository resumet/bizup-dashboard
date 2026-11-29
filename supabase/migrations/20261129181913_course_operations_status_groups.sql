create function public.course_operations_status_counts(p_workspace_id uuid)
returns table (status text, course_count bigint)
language sql stable security invoker set search_path = '' as $$
  select c.status, count(*)
  from public.courses c
  where c.workspace_id = p_workspace_id
  group by c.status
$$;

create function public.course_operations_list_activity(p_workspace_id uuid, p_status text, p_today date)
returns table (
  course_id uuid,
  wbs_total_item_count bigint,
  wbs_overdue_item_count bigint,
  google_ad_lead_cost numeric,
  meta_ad_lead_cost numeric,
  ad_performance_dashboard_id uuid,
  ad_leads numeric,
  chat_room_members bigint,
  free_applicant_count integer
)
language sql stable security invoker set search_path = '' as $$
  select c.id, progress.total, progress.overdue,
    metrics.google_cost, metrics.meta_cost, ad.id,
    coalesce(metrics.leads, 0), latest.chat_room_members, roster.applicant_count
  from public.courses c
  left join public.course_free_students roster on roster.course_id = c.id
  left join public.ad_performance_dashboards ad
    on ad.course_id = c.id and ad.workspace_id = c.workspace_id and ad.service_scope = 'bizup'
  cross join lateral (
    select count(*) as total, count(*) filter (
      where coalesce(item ->> 'completed', 'false') <> 'true'
        and coalesce(nullif(item ->> 'dueDate', ''), nullif(item ->> 'startDate', '')) ~ '^\d{4}-\d{2}-\d{2}$'
        and coalesce(nullif(item ->> 'dueDate', ''), nullif(item ->> 'startDate', '')) < to_char(p_today, 'YYYY-MM-DD')
    ) as overdue
    from public.course_wbs wbs
    cross join lateral jsonb_array_elements(wbs.items) as entry(item)
    where wbs.course_id = c.id and wbs.workspace_id = c.workspace_id
  ) progress
  cross join lateral (
    select sum(m.google_spend)::numeric / nullif(sum(m.google_ad_leads), 0) as google_cost,
      sum(m.meta_spend)::numeric / nullif(sum(m.meta_ad_leads), 0) as meta_cost,
      sum(m.google_ad_leads + m.meta_ad_leads) as leads
    from public.ad_performance_dashboard_metrics m
    where m.dashboard_id = ad.id
  ) metrics
  left join lateral (
    select m.chat_room_members from public.ad_performance_dashboard_metrics m
    where m.dashboard_id = ad.id and m.chat_room_members is not null
    order by m.metric_date desc
    limit 1
  ) latest on true
  where c.workspace_id = p_workspace_id and c.status = p_status
$$;

revoke all on function public.course_operations_status_counts(uuid),
  public.course_operations_list_activity(uuid, text, date) from public, anon, authenticated;
grant execute on function public.course_operations_status_counts(uuid),
  public.course_operations_list_activity(uuid, text, date) to service_role;

notify pgrst, 'reload schema';

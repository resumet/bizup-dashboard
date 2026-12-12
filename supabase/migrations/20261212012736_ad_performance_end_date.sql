alter table public.ad_performance_dashboards
  add column end_date date check (end_date >= start_date);

create or replace view public.ad_performance_dashboard_summaries with (security_invoker = true) as
select dashboard.id, dashboard.workspace_id, dashboard.course_id, dashboard.start_date, dashboard.total_budget, dashboard.updated_at,
  (select count(*) from public.ad_performance_dashboard_metrics metric where metric.dashboard_id = dashboard.id)::bigint as metric_count,
  coalesce((select sum(metric.google_spend + metric.meta_spend) from public.ad_performance_dashboard_metrics metric where metric.dashboard_id = dashboard.id), 0)::bigint as spend,
  coalesce((select sum(metric.google_ad_leads + metric.meta_ad_leads) from public.ad_performance_dashboard_metrics metric where metric.dashboard_id = dashboard.id), 0)::bigint as ad_leads,
  coalesce((select sum(metric.google_landing_leads + metric.meta_landing_leads) from public.ad_performance_dashboard_metrics metric where metric.dashboard_id = dashboard.id), 0)::bigint as paid_landing_leads,
  coalesce((select sum(value.lead_count) from public.ad_performance_organic_metric_values value where value.dashboard_id = dashboard.id), 0)::bigint as organic_landing_leads,
  coalesce((select metric.admin_cumulative_leads from public.ad_performance_dashboard_metrics metric where metric.dashboard_id = dashboard.id order by metric.metric_date desc limit 1), 0)::bigint as admin_cumulative_leads,
  dashboard.service_scope, dashboard.end_date
from public.ad_performance_dashboards dashboard;

notify pgrst, 'reload schema';

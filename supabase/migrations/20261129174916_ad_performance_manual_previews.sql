create table public.ad_performance_manual_previews (
  dashboard_id uuid not null references public.ad_performance_dashboards(id) on delete cascade,
  actor_id uuid not null references auth.users(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  fingerprint text not null,
  source_digest text not null,
  source_versions jsonb not null,
  roster_version timestamptz not null,
  next_state jsonb not null,
  expires_at timestamptz not null,
  primary key (dashboard_id, actor_id)
);
create index ad_performance_manual_previews_expiry_idx on public.ad_performance_manual_previews(expires_at);
alter table public.ad_performance_manual_previews enable row level security;
revoke all on public.ad_performance_manual_previews from public, anon, authenticated;
grant select, insert, update, delete on public.ad_performance_manual_previews to service_role;

-- Validate all live links and the imported applicant snapshot in the same
-- transaction as the existing version-checked metric/sheet update.
create function public.save_ad_performance_manual_update(
  p_dashboard_id uuid, p_actor_id uuid, p_expected_version integer,
  p_spreadsheet_url text, p_spreadsheet_id text, p_sheet_name text,
  p_source_rows jsonb, p_tracking_file_name text, p_tracking_data jsonb,
  p_manual_inputs jsonb, p_metric_snapshot jsonb,
  p_workspace_id uuid, p_course_id uuid, p_start_date date, p_landing_url text,
  p_roster_version timestamptz, p_require_ongoing boolean
) returns integer
language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.ad_performance_dashboards d
  join public.courses c on c.id = d.course_id and c.workspace_id = d.workspace_id
  join public.course_free_students r on r.course_id = c.id
  where d.id = p_dashboard_id and d.workspace_id = p_workspace_id and d.service_scope = 'bizup'
    and d.course_id = p_course_id and d.start_date = p_start_date
    and (not p_require_ongoing or c.status = 'ongoing')
    and btrim(c.landing_page_link) = p_landing_url and r.source_url = p_landing_url
    and r.updated_at = p_roster_version
  for update of d for share of c, r;
  if not found then raise exception 'MANUAL_UPDATE_CHANGED'; end if;
  return public.save_ad_performance_sheet_state(p_dashboard_id, p_actor_id, p_expected_version,
    p_spreadsheet_url, p_spreadsheet_id, p_sheet_name, p_source_rows, p_tracking_file_name,
    p_tracking_data, p_manual_inputs, p_metric_snapshot);
end;
$$;
revoke all on function public.save_ad_performance_manual_update(uuid,uuid,integer,text,text,text,jsonb,text,jsonb,jsonb,jsonb,uuid,uuid,date,text,timestamptz,boolean)
  from public, anon, authenticated;
grant execute on function public.save_ad_performance_manual_update(uuid,uuid,integer,text,text,text,jsonb,text,jsonb,jsonb,jsonb,uuid,uuid,date,text,timestamptz,boolean)
  to service_role;

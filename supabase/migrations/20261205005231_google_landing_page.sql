alter table public.courses add column google_landing_page_link text not null default '';
-- A Google-only update has no base free-student roster to version.
alter table public.ad_performance_manual_previews alter column roster_version drop not null;

drop function public.save_ad_performance_manual_update(uuid,uuid,integer,text,text,text,jsonb,text,jsonb,jsonb,jsonb,uuid,uuid,date,text,timestamptz,boolean);
create function public.save_ad_performance_manual_update(
  p_dashboard_id uuid, p_actor_id uuid, p_expected_version integer,
  p_spreadsheet_url text, p_spreadsheet_id text, p_sheet_name text,
  p_source_rows jsonb, p_tracking_file_name text, p_tracking_data jsonb,
  p_manual_inputs jsonb, p_metric_snapshot jsonb,
  p_workspace_id uuid, p_course_id uuid, p_start_date date, p_landing_url text,
  p_roster_version timestamptz, p_require_ongoing boolean, p_google_landing_url text default ''
) returns integer
language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.ad_performance_dashboards d
  join public.courses c on c.id = d.course_id and c.workspace_id = d.workspace_id
  where d.id = p_dashboard_id and d.workspace_id = p_workspace_id and d.service_scope = 'bizup'
    and d.course_id = p_course_id and d.start_date = p_start_date
    and (not p_require_ongoing or c.status = 'ongoing')
    and btrim(coalesce(c.landing_page_link, '')) = p_landing_url
    and btrim(c.google_landing_page_link) = p_google_landing_url
    and (p_landing_url <> '' or p_google_landing_url <> '')
  for update of d for share of c;
  if not found then raise exception 'MANUAL_UPDATE_CHANGED'; end if;
  if p_landing_url <> '' then
    perform 1 from public.course_free_students r
      where r.course_id = p_course_id and r.source_url = p_landing_url and r.updated_at = p_roster_version
      for share;
    if not found then raise exception 'MANUAL_UPDATE_CHANGED'; end if;
  elsif p_roster_version is not null then
    raise exception 'MANUAL_UPDATE_CHANGED';
  end if;
  return public.save_ad_performance_sheet_state(p_dashboard_id, p_actor_id, p_expected_version,
    p_spreadsheet_url, p_spreadsheet_id, p_sheet_name, p_source_rows, p_tracking_file_name,
    p_tracking_data, p_manual_inputs, p_metric_snapshot);
end;
$$;
revoke all on function public.save_ad_performance_manual_update(uuid,uuid,integer,text,text,text,jsonb,text,jsonb,jsonb,jsonb,uuid,uuid,date,text,timestamptz,boolean,text)
  from public, anon, authenticated;
grant execute on function public.save_ad_performance_manual_update(uuid,uuid,integer,text,text,text,jsonb,text,jsonb,jsonb,jsonb,uuid,uuid,date,text,timestamptz,boolean,text)
  to service_role;

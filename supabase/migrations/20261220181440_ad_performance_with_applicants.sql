-- Save both snapshots in one transaction. A stale sheet, course or roster rolls back both writes.
create function public.save_ad_performance_with_applicants(
  p_dashboard_id uuid, p_actor_id uuid, p_expected_version integer,
  p_spreadsheet_url text, p_spreadsheet_id text, p_sheet_name text,
  p_source_rows jsonb, p_tracking_file_name text, p_tracking_data jsonb,
  p_manual_inputs jsonb, p_metric_snapshot jsonb,
  p_workspace_id uuid, p_course_id uuid, p_start_date date, p_landing_url text,
  p_roster_version timestamptz, p_require_ongoing boolean, p_google_landing_url text,
  p_applicants jsonb
) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  roster_stamp timestamptz;
  source text := coalesce(nullif(p_landing_url, ''), p_google_landing_url);
begin
  if jsonb_typeof(p_applicants) is distinct from 'array' then
    raise exception 'INVALID_APPLICANT_LIST';
  end if;

  -- Take the same dashboard lock first as the existing sheet writer.
  perform 1 from public.ad_performance_dashboards
    where id = p_dashboard_id and workspace_id = p_workspace_id and course_id = p_course_id
      and service_scope = 'bizup' and start_date = p_start_date
    for update;
  if not found then raise exception 'MANUAL_UPDATE_CHANGED'; end if;

  if p_roster_version is null then
    insert into public.course_free_students (course_id, source_url, rows, updated_by, updated_at)
    values (p_course_id, source, p_applicants, p_actor_id, clock_timestamp())
    on conflict (course_id) do nothing returning updated_at into roster_stamp;
  else
    update public.course_free_students
       set source_url = source, rows = p_applicants, updated_by = p_actor_id, updated_at = clock_timestamp()
     where course_id = p_course_id and updated_at = p_roster_version
     returning updated_at into roster_stamp;
  end if;
  if roster_stamp is null then raise exception 'MANUAL_UPDATE_CHANGED'; end if;

  -- Reuse the course/link guards, membership and expected sheet version checks.
  return public.save_ad_performance_manual_update(
    p_dashboard_id, p_actor_id, p_expected_version, p_spreadsheet_url, p_spreadsheet_id,
    p_sheet_name, p_source_rows, p_tracking_file_name, p_tracking_data, p_manual_inputs,
    p_metric_snapshot, p_workspace_id, p_course_id, p_start_date, p_landing_url,
    case when p_landing_url <> '' then roster_stamp end, p_require_ongoing, p_google_landing_url
  );
end;
$$;
revoke all on function public.save_ad_performance_with_applicants(uuid,uuid,integer,text,text,text,jsonb,text,jsonb,jsonb,jsonb,uuid,uuid,date,text,timestamptz,boolean,text,jsonb)
  from public, anon, authenticated;
grant execute on function public.save_ad_performance_with_applicants(uuid,uuid,integer,text,text,text,jsonb,text,jsonb,jsonb,jsonb,uuid,uuid,date,text,timestamptz,boolean,text,jsonb)
  to service_role;

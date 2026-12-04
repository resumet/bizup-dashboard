create table public.settlement_monthly_workbooks (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  period text not null check (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  version_id uuid not null unique default gen_random_uuid(),
  original_filename text not null,
  storage_path text not null check (split_part(storage_path, '/', 1) = workspace_id::text),
  checksum_sha256 text not null,
  primary key (workspace_id, period)
);
alter table public.settlement_monthly_workbooks enable row level security;
revoke all on public.settlement_monthly_workbooks from public, anon, authenticated;
grant select, insert, update on public.settlement_monthly_workbooks to service_role;

-- Retain the most recent stored original for each month, independently of the course.
with originals as (
  select p.workspace_id, (u.analysis_snapshot->>'periodYear') || '-' ||
    lpad(u.analysis_snapshot->>'periodMonth', 2, '0') as period,
    u.original_filename, u.storage_path, u.checksum_sha256, u.created_at, u.id
  from public.course_settlement_uploads u
  join public.course_settlement_projects p on p.id = u.settlement_id
  join storage.objects o on o.bucket_id = 'course-settlement-files' and o.name = u.storage_path
  where u.source_type = 'workbook' and split_part(u.storage_path, '/', 1) = p.workspace_id::text
    and (u.analysis_snapshot->>'periodYear') ~ '^[0-9]{4}$'
    and (u.analysis_snapshot->>'periodMonth') ~ '^([1-9]|1[0-2])$'
)
insert into public.settlement_monthly_workbooks(workspace_id,period,original_filename,storage_path,checksum_sha256)
select distinct on (workspace_id,period) workspace_id,period,original_filename,storage_path,checksum_sha256
from originals order by workspace_id,period,created_at desc,id desc;

-- Publish the library change, course inputs, calculated totals and version together.
create function public.save_settlement_workbooks(
  p_workspace uuid, p_settlement uuid, p_actor uuid, p_version integer, p_removed uuid[],
  p_files jsonb, p_result jsonb, p_reason text
) returns public.course_settlement_projects language plpgsql security invoker set search_path = '' as $$
declare
  project public.course_settlement_projects;
  item jsonb;
  monthly jsonb;
  months text[];
begin
  select * into strict project from public.course_settlement_projects
    where id = p_settlement and workspace_id = p_workspace for update;
  if project.latest_version <> p_version then raise exception 'SETTLEMENT_CHANGED'; end if;
  update public.course_settlement_uploads set is_active = false, replaced_at = now()
    where settlement_id = p_settlement and source_type = 'workbook' and id = any(p_removed);

  for item in select value from jsonb_array_elements(p_files) order by value->>'period' loop
    monthly := p_result->'monthlyAnalyses'->((item->>'analysisIndex')::integer);
    if item->>'libraryVersion' is not null then
      perform 1 from public.settlement_monthly_workbooks where workspace_id = p_workspace
        and period = item->>'period' and version_id = (item->>'libraryVersion')::uuid for share;
      if not found then raise exception 'WORKBOOK_CHANGED'; end if;
    else
      insert into public.settlement_monthly_workbooks as w
        (workspace_id,period,original_filename,storage_path,checksum_sha256)
      values (p_workspace,item->>'period',monthly->>'fileName',item->>'path',item->>'checksum')
      on conflict (workspace_id,period) do update set version_id = excluded.version_id,
        original_filename = excluded.original_filename, storage_path = excluded.storage_path,
        checksum_sha256 = excluded.checksum_sha256
      where (w.checksum_sha256,w.original_filename) is distinct from (excluded.checksum_sha256,excluded.original_filename);
    end if;
    insert into public.course_settlement_uploads(settlement_id,source_type,original_filename,storage_path,checksum_sha256,
      row_count,settlement_months,rows,analysis_snapshot,is_active,uploaded_by)
    values (p_settlement,'workbook',monthly->>'fileName',item->>'path',item->>'checksum',
      (item->>'rowCount')::integer,array[monthly->>'periodLabel'],'[]',monthly,true,p_actor)
    on conflict (settlement_id,source_type,checksum_sha256) do update set original_filename = excluded.original_filename,
      storage_path = excluded.storage_path, row_count = excluded.row_count, settlement_months = excluded.settlement_months,
      analysis_snapshot = excluded.analysis_snapshot, is_active = true, replaced_at = null;
  end loop;
  months := array(select value->>'periodLabel' from jsonb_array_elements(p_result->'monthlyAnalyses'));
  update public.course_settlement_projects set analysis_snapshot = p_result,
    statement_draft = coalesce(statement_draft,'{}') || jsonb_build_object('confirmedAt','',
      'status',case when p_result is null then '작성중' else '검토대기' end),
    settlement_months = months, latest_version = p_version + 1, updated_at = now(),
    status = case when p_result is null then '자료대기' when (p_result->>'allMatched')::boolean then '검증완료' else '검증필요' end
    where id = p_settlement returning * into project;
  insert into public.course_settlement_versions(settlement_id,version,input_snapshot,result_snapshot,reason,calculated_by)
    values (p_settlement,project.latest_version,jsonb_build_object('upload_count',cardinality(months),'periods',months),
      coalesce(p_result,'{}'),p_reason,p_actor);
  return project;
end;
$$;
revoke all on function public.save_settlement_workbooks(uuid,uuid,uuid,integer,uuid[],jsonb,jsonb,text) from public, anon, authenticated;
grant execute on function public.save_settlement_workbooks(uuid,uuid,uuid,integer,uuid[],jsonb,jsonb,text) to service_role;
notify pgrst, 'reload schema';

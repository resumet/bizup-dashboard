create table public.ad_performance_batch_sheets (
  id uuid primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  actor_id uuid not null references auth.users(id) on delete cascade,
  spreadsheet_id text not null,
  targets jsonb not null check (jsonb_typeof(targets) = 'object'),
  sheet_rows jsonb check (jsonb_typeof(sheet_rows) = 'object'),
  expires_at timestamptz not null default (now() + interval '15 minutes')
);
create index ad_performance_batch_sheets_expiry on public.ad_performance_batch_sheets(expires_at);
create index ad_performance_batch_sheets_workspace on public.ad_performance_batch_sheets(workspace_id);
create index ad_performance_batch_sheets_actor on public.ad_performance_batch_sheets(actor_id);
alter table public.ad_performance_batch_sheets enable row level security;
revoke all on table public.ad_performance_batch_sheets from public, anon, authenticated, service_role;
grant select, insert, delete, update(sheet_rows) on public.ad_performance_batch_sheets to service_role;

-- Each course handler reads only its own tab, even when a workbook contains many.
create function public.read_ad_performance_batch_sheet(
  p_batch_id uuid, p_workspace_id uuid, p_actor_id uuid, p_dashboard_id uuid,
  p_course_id uuid, p_spreadsheet_id text, p_sheet_name text
) returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'rows', b.sheet_rows -> p_sheet_name,
    'names', case when b.sheet_rows is null then
      (select jsonb_agg(distinct t.value ->> 'sheetName') from jsonb_each(b.targets) t) end
  )
  from public.ad_performance_batch_sheets b
  where b.id = p_batch_id and b.workspace_id = p_workspace_id and b.actor_id = p_actor_id
    and b.spreadsheet_id = p_spreadsheet_id and b.expires_at > now()
    and b.targets -> p_dashboard_id::text = jsonb_build_object('courseId', p_course_id, 'sheetName', p_sheet_name);
$$;
revoke all on function public.read_ad_performance_batch_sheet(uuid,uuid,uuid,uuid,uuid,text,text) from public, anon, authenticated, service_role;
grant execute on function public.read_ad_performance_batch_sheet(uuid,uuid,uuid,uuid,uuid,text,text) to service_role;

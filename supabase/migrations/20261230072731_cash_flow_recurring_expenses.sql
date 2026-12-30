create table public.cash_flow_recurring_expenses (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  item_name text not null check (length(trim(item_name)) between 1 and 120),
  amount bigint not null check (amount between 1 and 1000000000000),
  frequency text not null check (frequency in ('daily','weekly','monthly','month_end','yearly')),
  start_date date not null,
  end_date date check (end_date >= start_date),
  revision integer not null default 1 check (revision > 0),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_at timestamptz not null default now()
);
create index cash_flow_recurring_workspace on public.cash_flow_recurring_expenses(workspace_id,start_date,id);
alter table public.cash_flow_recurring_expenses enable row level security;
revoke all on public.cash_flow_recurring_expenses from public,anon,authenticated;
grant select,insert,update,delete on public.cash_flow_recurring_expenses to service_role;

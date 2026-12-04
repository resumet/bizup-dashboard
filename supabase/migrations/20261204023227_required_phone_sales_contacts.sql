create table public.required_phone_sales_contacts (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  phone text not null check (phone ~ '^01[0-9]{9}$'),
  name text not null check (char_length(btrim(name)) between 1 and 100),
  primary key (workspace_id, phone)
);

alter table public.required_phone_sales_contacts enable row level security;
revoke all on public.required_phone_sales_contacts from public, anon, authenticated;
grant select, insert, delete on public.required_phone_sales_contacts to service_role;

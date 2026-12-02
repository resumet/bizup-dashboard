create table public.workspace_notes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  author_id uuid references auth.users(id) on delete set null,
  author_name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  summary text not null,
  search_text text not null,
  blocks jsonb not null check (jsonb_typeof(blocks) = 'array')
);
create index workspace_notes_list_idx on public.workspace_notes (workspace_id, updated_at desc, id);
alter table public.workspace_notes enable row level security;
revoke all on public.workspace_notes from public, anon, authenticated;
grant select, insert, update, delete on public.workspace_notes to service_role;

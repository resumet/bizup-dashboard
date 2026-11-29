create table public.course_replay_guide_templates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  draft jsonb not null check (jsonb_typeof(draft) = 'object'),
  unique (workspace_id, name)
);

alter table public.course_replay_guide_templates enable row level security;
revoke all on public.course_replay_guide_templates from public, anon, authenticated, service_role;
grant select, insert on public.course_replay_guide_templates to service_role;

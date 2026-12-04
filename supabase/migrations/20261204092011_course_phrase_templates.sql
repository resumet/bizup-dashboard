create table public.course_phrase_templates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  body text not null check (char_length(body) <= 20000 and btrim(body) <> ''),
  revision integer not null default 1 check (revision > 0)
);
create index course_phrase_templates_workspace_title on public.course_phrase_templates(workspace_id,title,id);
alter table public.course_phrase_templates enable row level security;
revoke all on public.course_phrase_templates from public, anon, authenticated;
grant select, delete on public.course_phrase_templates to authenticated;
grant insert(workspace_id,title,body), update(title,body,revision) on public.course_phrase_templates to authenticated;
create policy workspace_phrase_templates on public.course_phrase_templates for all to authenticated
  using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));

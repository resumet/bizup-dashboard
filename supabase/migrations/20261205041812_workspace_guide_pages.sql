create table public.workspace_guide_pages (
  id uuid primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 200),
  content jsonb not null check (case when jsonb_typeof(content) = 'array' then jsonb_array_length(content) between 1 and 500 else false end),
  version integer not null default 1 check (version > 0),
  updated_at timestamptz not null default now(),
  share_token uuid unique,
  share_enabled boolean not null default false,
  share_revision integer not null default 0,
  check (not share_enabled or share_token is not null)
);
create index workspace_guide_pages_list on public.workspace_guide_pages(workspace_id, updated_at desc, id);
alter table public.workspace_guide_pages enable row level security;
revoke all on public.workspace_guide_pages from public, anon, authenticated;
grant select, insert, update on public.workspace_guide_pages to service_role;

insert into storage.buckets (id, name, public, allowed_mime_types)
values ('guide-page-images','guide-page-images',false,array['image/webp']);

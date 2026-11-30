create table public.supply_request_receipts (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.supply_requests(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 255),
  mime_type text not null check (mime_type in ('application/pdf','image/jpeg','image/png','image/webp','image/gif')),
  content bytea not null check (octet_length(content) between 1 and 4194304),
  created_at timestamptz not null default now()
);
create unique index supply_request_receipts_content_idx on public.supply_request_receipts (request_id, sha256(content));
alter table public.supply_request_receipts enable row level security;
revoke all on public.supply_request_receipts from public, anon, authenticated, service_role;
grant select, insert on public.supply_request_receipts to service_role;

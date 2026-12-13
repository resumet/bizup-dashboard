-- Temporary, server-only copies of normalized ERP orders for multi-step previews.
create table public.erp_order_previews (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  actor_id uuid not null references auth.users(id) on delete cascade,
  instructor_name text not null,
  instructor_nickname text not null,
  file_name text not null,
  expected_products text[] not null,
  rows jsonb not null check (jsonb_typeof(rows) = 'array' and jsonb_array_length(rows) between 1 and 10000),
  expires_at timestamptz not null default (now() + interval '30 minutes')
);
create index erp_order_previews_expiration on public.erp_order_previews(expires_at);
alter table public.erp_order_previews enable row level security;
revoke all on public.erp_order_previews from public, anon, authenticated;
grant select, insert, delete on public.erp_order_previews to service_role;

do $$
begin
  if to_regprocedure('cron.schedule(text,text,text)') is not null then
    perform cron.schedule('bizup-expire-erp-order-previews', '*/10 * * * *',
      'delete from public.erp_order_previews where expires_at <= now()');
  end if;
end $$;
notify pgrst, 'reload schema';

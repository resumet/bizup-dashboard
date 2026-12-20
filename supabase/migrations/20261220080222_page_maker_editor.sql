create schema if not exists page_maker;

create or replace function page_maker.is_admin(p_workspace_id uuid)
returns boolean language sql stable security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.workspace_members wm
    where wm.workspace_id = p_workspace_id
      and wm.user_id = (select auth.uid())
      and wm.role in ('admin', 'super_admin')
  );
$$;

create or replace function page_maker.member_profiles(p_workspace_id uuid, p_user_ids uuid[])
returns table(user_id uuid, name text)
language sql stable security definer set search_path = ''
as $$
  with allowed as materialized (
    select exists (
      select 1 from public.workspace_members actor
      where actor.workspace_id = p_workspace_id and actor.user_id = (select auth.uid())
    ) as can_read
  ), directory as materialized (
    select person.user_id, person.name
    from allowed
    cross join lateral jsonb_to_recordset(public.personnel_directory(p_workspace_id))
      as person(user_id uuid, name text, active boolean)
    where allowed.can_read and person.active is distinct from false
  )
  select member.user_id,
    coalesce(
      nullif(btrim(directory.name), ''),
      nullif(btrim(users.raw_user_meta_data ->> 'display_name'), ''),
      nullif(btrim(users.raw_user_meta_data ->> 'full_name'), ''),
      nullif(split_part(users.email, '@', 1), ''),
      '팀원'
    )
  from allowed
  join public.workspace_members member on member.workspace_id = p_workspace_id
  join auth.users users on users.id = member.user_id
  left join directory on directory.user_id = member.user_id
  where allowed.can_read and member.user_id = any(coalesce(p_user_ids, '{}'::uuid[]));
$$;

create table page_maker.pages (
  id text primary key, workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null default '', kind text not null default 'page' check (kind in ('page', 'thumb')),
  rev text not null, parts int not null check (parts between 1 and 120),
  created_by uuid not null references auth.users(id), edited_by uuid not null references auth.users(id), updated_at bigint not null
);
create table page_maker.page_parts (
  workspace_id uuid not null references public.workspaces(id) on delete cascade, page_id text not null, rev text not null,
  idx int not null check (idx between 0 and 119), text text not null check (char_length(text) <= 180000),
  primary key (workspace_id, page_id, rev, idx)
);
create table page_maker.leases (
  path text not null, workspace_id uuid not null references public.workspaces(id) on delete cascade,
  holder text not null, expires_at timestamptz not null, body jsonb not null default '{}'::jsonb,
  primary key (workspace_id, path)
);

create or replace function page_maker.keep_page_owner()
returns trigger language plpgsql set search_path = pg_catalog
as $$
begin
  if new.created_by is distinct from old.created_by or new.workspace_id is distinct from old.workspace_id then
    raise insufficient_privilege using message = 'Page owner and workspace cannot be changed';
  end if;
  return new;
end;
$$;
create trigger page_owner_immutable before update on page_maker.pages
for each row execute function page_maker.keep_page_owner();

create or replace function page_maker.acquire_lease(p_path text, p_holder text, p_ttl_ms int, p_data jsonb default null, p_workspace_id uuid default null)
returns boolean language plpgsql security definer set search_path = page_maker, public, pg_temp as $$
declare ttl int := least(600000, greatest(1000, coalesce(nullif(p_ttl_ms, 0), 30000)));
begin
  if p_workspace_id is null or not exists (select 1 from public.workspace_members wm where wm.workspace_id = p_workspace_id and wm.user_id = (select auth.uid()))
    or p_path !~ '^(locks|editing)/[A-Za-z0-9_-]{1,160}$' then return false; end if;
  insert into page_maker.leases(path, workspace_id, holder, expires_at, body)
  values (p_path, p_workspace_id, p_holder, now() + make_interval(secs => ttl / 1000.0), coalesce(p_data, '{}'::jsonb))
  on conflict (workspace_id, path) do update set holder = excluded.holder, expires_at = excluded.expires_at,
    body = page_maker.leases.body || coalesce(p_data, '{}'::jsonb)
    where page_maker.leases.workspace_id = excluded.workspace_id
      and (page_maker.leases.expires_at < now() or page_maker.leases.holder = excluded.holder);
  return found;
end;
$$;
revoke all on function page_maker.is_admin(uuid) from public, anon;
grant execute on function page_maker.is_admin(uuid) to authenticated;
revoke all on function page_maker.member_profiles(uuid, uuid[]) from public, anon;
grant execute on function page_maker.member_profiles(uuid, uuid[]) to authenticated;
revoke all on function page_maker.acquire_lease(text, text, int, jsonb, uuid) from public, anon;

alter table page_maker.pages enable row level security;
alter table page_maker.page_parts enable row level security;
alter table page_maker.leases enable row level security;
create policy pages_member_read on page_maker.pages for select to authenticated using (exists (select 1 from public.workspace_members wm where wm.workspace_id = pages.workspace_id and wm.user_id = (select auth.uid())));
create policy pages_member_insert on page_maker.pages for insert to authenticated with check (exists (select 1 from public.workspace_members wm where wm.workspace_id = pages.workspace_id and wm.user_id = (select auth.uid())) and created_by = (select auth.uid()) and edited_by = (select auth.uid()));
create policy pages_member_update on page_maker.pages for update to authenticated using (exists (select 1 from public.workspace_members wm where wm.workspace_id = pages.workspace_id and wm.user_id = (select auth.uid()))) with check (exists (select 1 from public.workspace_members wm where wm.workspace_id = pages.workspace_id and wm.user_id = (select auth.uid())) and edited_by = (select auth.uid()));
create policy pages_owner_delete on page_maker.pages for delete to authenticated using (created_by = (select auth.uid()) or page_maker.is_admin(workspace_id));
create policy parts_member_all on page_maker.page_parts for all
  to authenticated
  using (exists (select 1 from public.workspace_members wm where wm.workspace_id = page_parts.workspace_id and wm.user_id = (select auth.uid())))
  with check (exists (select 1 from public.workspace_members wm where wm.workspace_id = page_parts.workspace_id and wm.user_id = (select auth.uid())));
create policy leases_member_read on page_maker.leases for select
  to authenticated
  using (exists (select 1 from public.workspace_members wm where wm.workspace_id = leases.workspace_id and wm.user_id = (select auth.uid())));
create policy leases_member_delete on page_maker.leases for delete
  to authenticated
  using (exists (select 1 from public.workspace_members wm where wm.workspace_id = leases.workspace_id and wm.user_id = (select auth.uid())));
grant usage on schema page_maker to authenticated;
grant select, insert, update, delete on page_maker.pages, page_maker.page_parts to authenticated;
grant select on page_maker.leases to authenticated;
grant execute on function page_maker.acquire_lease(text, text, int, jsonb, uuid) to authenticated;
do $$ begin alter publication supabase_realtime add table page_maker.pages; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table page_maker.leases; exception when duplicate_object then null; end $$;

-- Keep the backing schema private to PostgREST. Views run under the caller's RLS.
create view public.page_maker_pages with (security_invoker=true) as select * from page_maker.pages;
create view public.page_maker_page_parts with (security_invoker=true) as select * from page_maker.page_parts;
create view public.page_maker_leases with (security_invoker=true) as select * from page_maker.leases;
revoke all on public.page_maker_pages, public.page_maker_page_parts, public.page_maker_leases from public, anon, authenticated;
grant select, delete on public.page_maker_pages, public.page_maker_page_parts to authenticated;
grant select on public.page_maker_leases to authenticated;

create function public.page_maker_member_profiles(p_workspace_id uuid, p_user_ids uuid[])
returns table(user_id uuid, name text) language sql stable security invoker set search_path = ''
as $$ select * from page_maker.member_profiles(p_workspace_id,p_user_ids) $$;
create function public.page_maker_acquire_lease(p_path text,p_holder text,p_ttl_ms int,p_data jsonb,p_workspace_id uuid)
returns boolean language sql security invoker set search_path = ''
as $$ select page_maker.acquire_lease(p_path,p_holder,p_ttl_ms,p_data,p_workspace_id) $$;
create function public.page_maker_put_part(p_workspace_id uuid,p_page_id text,p_rev text,p_idx int,p_text text)
returns void language sql security invoker set search_path = ''
as $$
  insert into page_maker.page_parts(workspace_id,page_id,rev,idx,text)
  values(p_workspace_id,p_page_id,p_rev,p_idx,p_text)
  on conflict (workspace_id,page_id,rev,idx) do update set text=excluded.text
$$;
create function public.page_maker_save(p_workspace_id uuid,p_id text,p_name text,p_rev text,p_parts int,p_updated_at bigint)
returns void language plpgsql security invoker set search_path = ''
as $$
begin
  if (select count(*) from page_maker.page_parts where workspace_id=p_workspace_id and page_id=p_id and rev=p_rev and idx<p_parts) <> p_parts then
    raise exception 'Incomplete document';
  end if;
  update page_maker.pages set name=p_name,rev=p_rev,parts=p_parts,edited_by=auth.uid(),updated_at=p_updated_at
    where workspace_id=p_workspace_id and id=p_id;
  if not found then
    insert into page_maker.pages(id,workspace_id,name,rev,parts,created_by,edited_by,updated_at)
    values(p_id,p_workspace_id,p_name,p_rev,p_parts,auth.uid(),auth.uid(),p_updated_at);
  end if;
end;
$$;
revoke all on function public.page_maker_member_profiles(uuid,uuid[]), public.page_maker_acquire_lease(text,text,int,jsonb,uuid),
  public.page_maker_put_part(uuid,text,text,int,text), public.page_maker_save(uuid,text,text,text,int,bigint) from public,anon;
grant execute on function public.page_maker_member_profiles(uuid,uuid[]), public.page_maker_acquire_lease(text,text,int,jsonb,uuid),
  public.page_maker_put_part(uuid,text,text,int,text), public.page_maker_save(uuid,text,text,text,int,bigint) to authenticated;

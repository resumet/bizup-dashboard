create table public.course_information_shares (
  course_id uuid primary key references public.courses(id) on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  enabled boolean not null,
  revision integer not null default 1
);
alter table public.course_information_shares enable row level security;
revoke all on public.course_information_shares from public, anon, authenticated;
grant select, insert, update on public.course_information_shares to service_role;

create function public.set_course_information_share(
  p_workspace uuid, p_course uuid, p_action text, p_revision integer
) returns setof public.course_information_shares
language plpgsql security invoker set search_path = '' as $$
begin
  if p_action not in ('open','close','stop') then raise exception 'Invalid action'; end if;
  if not exists (select 1 from public.courses where id = p_course and workspace_id = p_workspace) then
    return;
  end if;
  if p_revision = 0 then
    if p_action = 'open' then
      return query insert into public.course_information_shares(course_id, enabled) values (p_course, true)
        on conflict (course_id) do nothing returning *;
    end if;
  else
    return query update public.course_information_shares set enabled = (p_action = 'open'),
      token = case when p_action = 'stop' then gen_random_uuid() else token end,
      revision = revision + 1
    where course_id = p_course and revision = p_revision returning *;
  end if;
end;
$$;

create function public.save_shared_course_information(
  p_token uuid, p_revision integer, p_section text, p_value jsonb
) returns integer language plpgsql security invoker set search_path = '' as $$
declare
  course uuid;
  workspace uuid;
  next_revision integer;
begin
  if p_section not in ('sessions', 'gifts', 'giftFolder') or p_section is null then
    raise exception 'Invalid public section';
  end if;
  -- Serialize saves with disabling or revoking the shared link.
  select c.id, c.workspace_id into course, workspace
    from public.course_information_shares s join public.courses c on c.id = s.course_id
    where s.token = p_token and s.enabled for share of s;
  if not found then return -1; end if;
  if p_section = 'giftFolder' then
    if jsonb_typeof(p_value) is distinct from 'string' then raise exception 'Invalid folder'; end if;
    update public.courses set paid_course_gift_folder_link = p_value #>> '{}',
      course_info_revision = course_info_revision + 1
      where id = course and course_info_revision = p_revision returning course_info_revision into next_revision;
    return next_revision;
  end if;
  return public.save_course_information(workspace, course, p_revision, p_section, p_value);
end;
$$;

revoke all on function public.set_course_information_share(uuid,uuid,text,integer),
  public.save_shared_course_information(uuid,integer,text,jsonb) from public, anon, authenticated;
grant execute on function public.set_course_information_share(uuid,uuid,text,integer),
  public.save_shared_course_information(uuid,integer,text,jsonb) to service_role;

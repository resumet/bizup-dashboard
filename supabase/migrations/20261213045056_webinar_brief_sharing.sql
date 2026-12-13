create table public.webinar_brief_shares (
  course_id uuid primary key references public.courses(id) on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  enabled boolean not null,
  revision integer not null default 1
);
alter table public.webinar_brief_shares enable row level security;
revoke all on public.webinar_brief_shares from public, anon, authenticated;
grant select, insert, update on public.webinar_brief_shares to service_role;

create function public.set_webinar_brief_share(
  p_workspace uuid, p_course uuid, p_action text, p_revision integer
) returns setof public.webinar_brief_shares
language plpgsql security invoker set search_path = '' as $$
begin
  if p_action not in ('open','close','stop') then raise exception 'Invalid action'; end if;
  if not exists (select 1 from public.courses where id = p_course and workspace_id = p_workspace) then
    return;
  end if;
  if p_revision = 0 then
    if p_action = 'open' then
      return query insert into public.webinar_brief_shares(course_id, enabled) values (p_course, true)
        on conflict (course_id) do nothing returning *;
    end if;
  else
    return query update public.webinar_brief_shares set enabled = (p_action = 'open'),
      token = case when p_action = 'stop' then gen_random_uuid() else token end,
      revision = revision + 1
    where course_id = p_course and revision = p_revision returning *;
  end if;
end;
$$;

revoke all on function public.set_webinar_brief_share(uuid,uuid,text,integer) from public, anon, authenticated;
grant execute on function public.set_webinar_brief_share(uuid,uuid,text,integer) to service_role;

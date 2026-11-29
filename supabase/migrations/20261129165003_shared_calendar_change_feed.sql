-- Incrementing the workspace row serializes writers through commit. A sequence
-- alone could let a reader advance past an earlier, still-uncommitted change.
create table calendar_private.sync_heads (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  revision bigint not null
);
create table calendar_private.sync_changes (
  workspace_id uuid not null references calendar_private.sync_heads(workspace_id) on delete cascade,
  revision bigint not null,
  kind text not null,
  item_id uuid,
  primary key (workspace_id, revision)
);
revoke all on calendar_private.sync_heads, calendar_private.sync_changes from public, anon, authenticated, service_role;
grant select on calendar_private.sync_heads, calendar_private.sync_changes to service_role;

create function calendar_private.record_change(wid uuid, kind text, item_id uuid)
returns void language plpgsql set search_path = '' as $$
declare next_revision bigint;
begin
  -- Cascading workspace deletion has no remaining subscribers.
  if not exists(select from public.workspaces w where w.id = wid) then return; end if;
  insert into calendar_private.sync_heads as head values (wid, 1)
    on conflict (workspace_id) do update set revision = head.revision + 1
    returning revision into next_revision;
  insert into calendar_private.sync_changes values (wid, next_revision, kind, item_id);
  if next_revision % 128 = 0 then
    delete from calendar_private.sync_changes where workspace_id = wid and revision <= next_revision - 512;
  end if;
end;
$$;

create function calendar_private.track_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  kind text := tg_argv[0];
  old_id uuid;
  new_id uuid;
begin
  if tg_op <> 'INSERT' then
    if kind = 'external' then old_id := old.dashboard_id;
    elsif kind <> 'leave' then old_id := old.id;
    end if;
  end if;
  if tg_op <> 'DELETE' then
    if kind = 'external' then new_id := new.dashboard_id;
    elsif kind <> 'leave' then new_id := new.id;
    end if;
  end if;
  if kind = 'leave' then
    if tg_op = 'INSERT' and new.status <> 'approved' then return null; end if;
    if tg_op = 'DELETE' and old.status <> 'approved' then return null; end if;
    if tg_op = 'UPDATE' and old.status <> 'approved' and new.status <> 'approved' then return null; end if;
  end if;
  if tg_op = 'DELETE' then
    perform calendar_private.record_change(old.workspace_id, kind, old_id);
  else
    if tg_op = 'UPDATE' and (old.workspace_id,old_id) is distinct from (new.workspace_id,new_id) then
      perform calendar_private.record_change(old.workspace_id, kind, old_id);
    end if;
    perform calendar_private.record_change(new.workspace_id, kind, new_id);
  end if;
  return null;
end;
$$;
revoke all on function calendar_private.record_change(uuid,text,uuid), calendar_private.track_change()
  from public, anon, authenticated, service_role;

create trigger shared_calendar_sync_event after insert or update or delete on public.shared_calendar_events
  for each row execute function calendar_private.track_change('event');
create trigger shared_calendar_sync_type after insert or update or delete on public.shared_calendar_meeting_types
  for each row execute function calendar_private.track_change('meeting_type');
create trigger shared_calendar_sync_course after insert or delete or update of workspace_id,id,name,instructor_name,cohort,free_webinar_at,status on public.courses
  for each row execute function calendar_private.track_change('course');
create trigger shared_calendar_sync_external after insert or delete or update of workspace_id,dashboard_id,course_name,instructor_name,cohort,webinar_date on public.external_marketing_projects
  for each row execute function calendar_private.track_change('external');
create trigger shared_calendar_sync_leave after insert or delete or update of workspace_id,user_id,leave_date,unit,status on public.hr_leave_requests
  for each row execute function calendar_private.track_change('leave');

-- The HR overlay depends on account confirmation, expiring bans, membership
-- and personnel records. Check those only for readers displaying this overlay.
create function calendar_private.leave_roster_key(wid uuid, viewer uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case when not public.personnel_access(wid,viewer) then 'denied' else md5(jsonb_build_array(
    (select jsonb_agg(jsonb_build_array(u.id,u.email,u.created_at,u.raw_user_meta_data->>'display_name',
      u.email_confirmed_at is not null,u.raw_app_meta_data->'account_disabled',coalesce(u.banned_until > now(),false)) order by u.id)
      from public.workspace_members m join auth.users u on u.id=m.user_id where m.workspace_id=wid),
    (select jsonb_agg(p order by p->>'user_id') from jsonb_array_elements(public.personnel_directory(wid)) p)
  )::text) end;
$$;
revoke all on function calendar_private.leave_roster_key(uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function calendar_private.leave_roster_key(uuid,uuid) to service_role;

create function public.shared_calendar_changes(p_workspace_id uuid, p_after bigint default null, p_viewer_id uuid default null)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with head as (
    select coalesce((select revision from calendar_private.sync_heads where workspace_id=p_workspace_id),0) as revision
  ), state as (
    select revision, p_after is null or p_after < revision-512 or p_after > revision as reset from head
  )
  select jsonb_build_object('revision',revision,'reset',reset,
    'leaveKey',case when p_viewer_id is null then '' else calendar_private.leave_roster_key(p_workspace_id,p_viewer_id) end,
    'changes',case when reset or revision = p_after then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('kind',k.kind,'id',k.item_id)) from (
        select distinct kind,item_id from calendar_private.sync_changes
        where workspace_id=p_workspace_id and calendar_private.sync_changes.revision > p_after
          and (kind <> 'leave' or p_viewer_id is not null)
      ) k
    ),'[]'::jsonb) end)
  from state;
$$;
revoke all on function public.shared_calendar_changes(uuid,bigint,uuid) from public, anon, authenticated, service_role;
grant execute on function public.shared_calendar_changes(uuid,bigint,uuid) to service_role;

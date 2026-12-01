alter table public.course_orders
  add column deposit_bank text,
  add column deposit_account text,
  add column deposit_deadline timestamptz;

create table public.deposit_message_templates (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  code text not null, body text not null,
  send_type text not null check (send_type in ('sms','lms'))
);

create table public.deposit_message_history (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  order_id uuid not null, -- Retain the snapshot when a later import removes the order.
  actor_id uuid not null, recipient text not null, phone text not null,
  body text not null, template_code text not null, send_type text not null,
  fingerprint text not null, created_at timestamptz not null default now(),
  status text not null default 'sending' check (status in ('sending','accepted','failed','unknown')),
  provider_id text, detail text
);
create unique index deposit_message_once on public.deposit_message_history(course_id,fingerprint) where status <> 'failed';
create index deposit_message_history_recent on public.deposit_message_history(course_id,created_at desc,id);
alter table public.deposit_message_templates enable row level security;
alter table public.deposit_message_history enable row level security;
revoke all on public.deposit_message_templates, public.deposit_message_history from public, anon, authenticated;
grant select, insert, update on public.deposit_message_templates, public.deposit_message_history to service_role;

-- Lock the same course as the order import, then verify the exact preview snapshot before reserving a send.
create function public.reserve_deposit_message(p_course uuid,p_order uuid,p_actor uuid,p_snapshot jsonb,p_message jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  c public.courses%rowtype;
  o public.course_orders%rowtype;
  t public.deposit_message_templates%rowtype;
  send_id uuid;
begin
  select * into strict c from public.courses where id=p_course for share;
  if not exists(select 1 from public.workspace_members where workspace_id=c.workspace_id and user_id=p_actor) then
    raise exception 'forbidden';
  end if;
  select * into strict o from public.course_orders where course_id=p_course and id=p_order for share;
  select * into strict t from public.deposit_message_templates where workspace_id=c.workspace_id for share;
  if c.name is distinct from p_snapshot->>'course' or o.status is distinct from p_snapshot->>'status'
    or o.phone is distinct from p_snapshot->>'phone' or o.member_name is distinct from p_snapshot->>'name'
    or o.deposit_deadline is null or o.deposit_deadline <= now()
    or o.deposit_deadline is distinct from (p_snapshot->>'deadline')::timestamptz
    or o.deposit_bank is distinct from p_snapshot->>'bank' or o.deposit_account is distinct from p_snapshot->>'account'
    or t.code is distinct from p_message->>'code' or t.send_type is distinct from p_message->>'sendType'
    or t.body is distinct from p_snapshot->>'template' then
    raise exception 'stale preview';
  end if;
  insert into public.deposit_message_history(course_id,order_id,actor_id,recipient,phone,body,template_code,send_type,fingerprint)
    values(p_course,p_order,p_actor,o.member_name,p_message->>'phone',p_message->>'body',t.code,t.send_type,p_message->>'fingerprint')
    on conflict do nothing returning id into send_id;
  return send_id;
end;
$$;
revoke all on function public.reserve_deposit_message(uuid,uuid,uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.reserve_deposit_message(uuid,uuid,uuid,jsonb,jsonb) to service_role;
notify pgrst, 'reload schema';

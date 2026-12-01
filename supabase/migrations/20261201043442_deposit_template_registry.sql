-- Lock the same course as the order import, then verify the exact preview snapshot before reserving a send.
create function public.reserve_registered_deposit_message(p_course uuid,p_order uuid,p_actor uuid,p_snapshot jsonb,p_message jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  c public.courses%rowtype;
  o public.course_orders%rowtype;
  t public.message_templates%rowtype;
  preview_body text;
  send_id uuid;
begin
  select * into strict c from public.courses where id=p_course for share;
  if not exists(select 1 from public.workspace_members where workspace_id=c.workspace_id and user_id=p_actor) then
    raise exception 'forbidden';
  end if;
  select * into strict o from public.course_orders where course_id=p_course and id=p_order for share;
  select * into strict t from public.message_templates where id=p_message->>'code'
    and (workspace_id=c.workspace_id or (workspace_id is null and is_system)) for share;
  select body into strict preview_body from public.message_template_previews
    where workspace_id=c.workspace_id and template_id=t.id for share;
  if c.name is distinct from p_snapshot->>'course' or o.status is distinct from p_snapshot->>'status'
    or o.phone is distinct from p_snapshot->>'phone' or o.member_name is distinct from p_snapshot->>'name'
    or o.deposit_deadline is null or o.deposit_deadline <= now()
    or o.deposit_deadline is distinct from (p_snapshot->>'deadline')::timestamptz
    or o.deposit_bank is distinct from p_snapshot->>'bank' or o.deposit_account is distinct from p_snapshot->>'account'
    or o.updated_at is distinct from (p_snapshot->>'revision')::timestamptz
    or t.variable_names is distinct from p_snapshot->'variableNames'
    or t.template_code is distinct from p_message->>'code' or t.send_type is distinct from p_message->>'sendType'
    or preview_body is distinct from p_snapshot->>'template' then
    raise exception 'stale preview';
  end if;
  insert into public.deposit_message_history(course_id,order_id,actor_id,recipient,phone,body,template_code,send_type,fingerprint)
    values(p_course,p_order,p_actor,o.member_name,p_message->>'phone',p_message->>'body',t.template_code,t.send_type,p_message->>'fingerprint')
    on conflict do nothing returning id into send_id;
  return send_id;
end;
$$;
revoke all on function public.reserve_registered_deposit_message(uuid,uuid,uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.reserve_registered_deposit_message(uuid,uuid,uuid,jsonb,jsonb) to service_role;
notify pgrst, 'reload schema';

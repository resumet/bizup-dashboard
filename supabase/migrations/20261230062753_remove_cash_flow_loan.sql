create function public.remove_cash_flow_loan(p_workspace uuid, p_id uuid, p_revision integer, p_records jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
declare
  current_records jsonb;
begin
  perform 1 from public.cash_flow_events
    where workspace_id=p_workspace and kind='loan' and id=p_id and revision=p_revision for update;
  if not found then return false; end if;

  select coalesce(jsonb_object_agg(r.id, r.paid), '{}'::jsonb) into current_records
    from (select id, paid from public.cash_flow_events
          where workspace_id=p_workspace and loan_id=p_id and kind='repayment' for update) r;
  if current_records is distinct from p_records then return false; end if;

  delete from public.cash_flow_events where workspace_id=p_workspace
    and ((kind='loan' and id=p_id) or (kind='repayment' and loan_id=p_id));
  return found;
end;
$$;
revoke all on function public.remove_cash_flow_loan(uuid,uuid,integer,jsonb) from public, anon, authenticated;
grant execute on function public.remove_cash_flow_loan(uuid,uuid,integer,jsonb) to service_role;

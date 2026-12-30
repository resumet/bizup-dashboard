create or replace function public.validate_cash_flow_ad_card() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='UPDATE' then
   if (new.kind,new.workspace_id,new.id) is distinct from (old.kind,old.workspace_id,old.id) then raise exception 'invalid card change'; end if;
   new.revision:=old.revision+1;
   new.recorded_at:=old.recorded_at;
   new.updated_at:=clock_timestamp();
 end if;
 if new.kind='advance' then
   perform 1 from public.cash_flow_ad_cards where workspace_id=new.workspace_id and kind='start' for key share;
   if not found then raise exception 'missing card start'; end if;
 end if;
 return new;
end $$;
revoke all on function public.validate_cash_flow_ad_card() from public,anon,authenticated;

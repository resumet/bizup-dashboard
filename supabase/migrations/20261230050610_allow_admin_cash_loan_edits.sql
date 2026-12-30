alter table public.cash_flow_events
  add column revision integer not null default 1,
  add column edited_by uuid,
  add column edited_at timestamptz;

create or replace function public.check_cash_flow_event() returns trigger language plpgsql set search_path='' as $$
declare
 today date := (now() at time zone 'Asia/Seoul')::date;
 principal bigint;
begin
 if tg_op='UPDATE' and old.kind='loan' then
   if (new.id,new.workspace_id,new.kind,new.created_by,new.ledger_net) is distinct from
      (old.id,old.workspace_id,old.kind,old.created_by,old.ledger_net) or new.edited_by is null then
     raise exception 'invalid loan update';
   end if;
   if new.event_date>today then raise exception 'future loan'; end if;
   if exists (select 1 from public.cash_flow_events
      where workspace_id=old.workspace_id and loan_id=old.id and event_date<new.event_date) then
     raise exception 'loan after repayment';
   end if;
   if new.amount < (select coalesce(sum(amount),0) from public.cash_flow_events
      where workspace_id=old.workspace_id and loan_id=old.id) then
     raise exception 'loan below repayments';
   end if;
   -- Keep the original ordering relative to same-day bank balance snapshots.
   new.recorded_at:=old.recorded_at;
   new.edited_at:=clock_timestamp();
   new.revision:=old.revision+1;
   return new;
 end if;
 if tg_op='UPDATE' and (old.kind<>'repayment' or old.paid or not new.paid or
   (new.workspace_id,new.loan_id,new.amount,new.event_date,new.kind,new.party) is distinct from
   (old.workspace_id,old.loan_id,old.amount,old.event_date,old.kind,old.party)) then
   raise exception 'invalid cash flow update';
 end if;
 new.recorded_at:=clock_timestamp();
 if new.kind='balance' then
   new.event_date:=today;
   select coalesce(sum(case when kind='income' then amount else -amount end),0)
   into new.ledger_net from public.cash_ledger_entries where workspace_id=new.workspace_id and entry_date=today;
 elsif new.kind='loan' then
   if new.event_date>today then raise exception 'future loan'; end if;
 else
   if new.paid and new.event_date>today then raise exception 'future payment'; end if;
   select amount into principal from public.cash_flow_events
   where workspace_id=new.workspace_id and id=new.loan_id and kind='loan' and event_date<=new.event_date for update;
   if principal is null or new.amount+(select coalesce(sum(amount),0) from public.cash_flow_events
       where workspace_id=new.workspace_id and loan_id=new.loan_id and id<>new.id)>principal then
     raise exception 'invalid repayment amount or date';
   end if;
 end if;
 return new;
end;
$$;
revoke all on function public.check_cash_flow_event() from public,anon,authenticated;

create table public.cash_flow_events (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 kind text not null check (kind in ('balance','loan','repayment')),
 event_date date not null,
 amount bigint not null check (amount between -1000000000000 and 1000000000000),
 party text not null default '' check (length(party)<=120),
 loan_id uuid,
 paid boolean not null default false,
 ledger_net bigint not null default 0,
 created_by uuid not null,
 recorded_at timestamptz not null default clock_timestamp(),
 paid_by uuid,
 unique (workspace_id,id),
 foreign key(workspace_id,loan_id) references public.cash_flow_events(workspace_id,id),
 check ((kind='balance' and party='' and loan_id is null and not paid)
   or (kind='loan' and amount>0 and length(trim(party))>0 and loan_id is null and not paid)
   or (kind='repayment' and amount>0 and length(trim(party))>0 and loan_id is not null and extract(day from event_date)=15)),
 check (paid=(paid_by is not null))
);
create index cash_flow_workspace_date on public.cash_flow_events(workspace_id,event_date);
create index cash_flow_loan on public.cash_flow_events(workspace_id,loan_id);
alter table public.cash_flow_events enable row level security;
revoke all on public.cash_flow_events from public,anon,authenticated;
grant select,insert,update,delete on public.cash_flow_events to service_role;

create function public.check_cash_flow_event() returns trigger language plpgsql set search_path='' as $$
declare
 today date := (now() at time zone 'Asia/Seoul')::date;
 principal bigint;
begin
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
create trigger cash_flow_event_check before insert or update on public.cash_flow_events
for each row execute function public.check_cash_flow_event();

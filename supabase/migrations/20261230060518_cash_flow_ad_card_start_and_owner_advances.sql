create table public.cash_flow_ad_cards (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 kind text not null check (kind in ('start','advance')),
 event_date date not null,
 amount bigint not null check ((kind='start' and amount=0) or (kind='advance' and amount between 1 and 1000000000000)),
 revision integer not null default 1 check (revision>0),
 created_by uuid not null,
 edited_by uuid,
 recorded_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp()
);
create unique index cash_flow_ad_cards_start on public.cash_flow_ad_cards(workspace_id) where kind='start';
create index cash_flow_ad_cards_dates on public.cash_flow_ad_cards(workspace_id,event_date);
alter table public.cash_flow_ad_cards enable row level security;
revoke all on public.cash_flow_ad_cards from public,anon,authenticated;
grant select,insert,update,delete on public.cash_flow_ad_cards to service_role;
create function public.validate_cash_flow_ad_card() returns trigger language plpgsql set search_path='' as $$
declare first_day date;
begin
 if tg_op='UPDATE' then
   if (new.kind,new.workspace_id,new.id) is distinct from (old.kind,old.workspace_id,old.id) then raise exception 'invalid card change'; end if;
   new.revision:=old.revision+1;
   new.recorded_at:=old.recorded_at;
   new.updated_at:=clock_timestamp();
 end if;
 if new.kind='advance' then
   select event_date into first_day from public.cash_flow_ad_cards where workspace_id=new.workspace_id and kind='start' for update;
   if first_day is null or new.event_date<first_day or new.event_date>(now() at time zone 'Asia/Seoul')::date then raise exception 'invalid transfer date'; end if;
 elsif exists(select 1 from public.cash_flow_ad_cards where workspace_id=new.workspace_id and kind='advance' and event_date<new.event_date) then
   raise exception 'start after transfer';
 end if;
 return new;
end $$;
revoke all on function public.validate_cash_flow_ad_card() from public,anon,authenticated;
create trigger validate_cash_flow_ad_card before insert or update on public.cash_flow_ad_cards for each row execute function public.validate_cash_flow_ad_card();

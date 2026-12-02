create table public.instructor_contract_inquiries (
  id uuid primary key,
  contract_id uuid not null references public.instructor_contracts(id) on delete cascade,
  parent_id uuid,
  author_role text not null check (author_role in ('viewer','admin')),
  quote text,
  quote_start integer,
  message text not null check (length(trim(message)) between 1 and 3000),
  created_at timestamptz not null default now(),
  unique (contract_id, id),
  foreign key (contract_id, parent_id) references public.instructor_contract_inquiries(contract_id,id) on delete cascade,
  check ((parent_id is null and author_role='viewer' and quote is not null and length(quote) between 1 and 2000 and quote_start is not null and quote_start >= 0)
      or (parent_id is not null and quote is null and quote_start is null))
);
create index instructor_contract_inquiries_history on public.instructor_contract_inquiries(contract_id,created_at,id);
alter table public.instructor_contract_inquiries enable row level security;
revoke all on public.instructor_contract_inquiries from public, anon, authenticated;
grant select,insert on public.instructor_contract_inquiries to service_role;

create function public.append_contract_inquiry(p_id uuid, p_code text, p_contract uuid, p_workspace uuid,
  p_parent uuid, p_quote text, p_start integer, p_message text)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  target uuid;
  sender text;
  prior public.instructor_contract_inquiries;
begin
  if p_code is not null then
    select id into target from public.instructor_contracts where public_code=p_code and public_enabled for update;
    sender := 'viewer';
  else
    select id into target from public.instructor_contracts where id=p_contract and workspace_id=p_workspace for update;
    sender := 'admin';
  end if;
  if target is null then raise exception 'contract_unavailable' using errcode='P0002'; end if;
  select * into prior from public.instructor_contract_inquiries where id=p_id;
  if found then
    if (prior.contract_id,prior.author_role,prior.parent_id,prior.quote,prior.quote_start,prior.message)
      is not distinct from (target,sender,p_parent,p_quote,p_start,p_message) then return; end if;
    raise exception 'request_conflict' using errcode='23505';
  end if;
  if p_parent is not null and not exists(select from public.instructor_contract_inquiries where contract_id=target and id=p_parent and parent_id is null)
    then raise exception 'inquiry_unavailable' using errcode='P0002'; end if;
  if sender='viewer' and (select count(*) from public.instructor_contract_inquiries where contract_id=target and author_role='viewer' and created_at > now()-interval '1 minute') >= 20
    then raise exception 'too_many_messages' using errcode='P0001'; end if;
  insert into public.instructor_contract_inquiries(id,contract_id,parent_id,author_role,quote,quote_start,message)
    values(p_id,target,p_parent,sender,p_quote,p_start,p_message);
end $$;
revoke all on function public.append_contract_inquiry(uuid,text,uuid,uuid,uuid,text,integer,text) from public,anon,authenticated;
grant execute on function public.append_contract_inquiry(uuid,text,uuid,uuid,uuid,text,integer,text) to service_role;

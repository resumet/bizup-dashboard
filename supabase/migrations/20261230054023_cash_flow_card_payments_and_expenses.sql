alter table public.cash_flow_events add column item_name text not null default ''
 check (length(item_name)<=120 and (kind='loan' or item_name=''));

create table public.cash_flow_items (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 event_date date not null,
 kind text not null check (kind in ('expense','google','meta')),
 course_id uuid,
 item_name text not null default '' check (length(item_name)<=120),
 amount bigint not null check (amount between 1 and 1000000000000),
 revision integer not null default 1 check (revision>0),
 created_by uuid not null,
 edited_by uuid,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 foreign key(course_id,workspace_id) references public.courses(id,workspace_id) on delete cascade,
 check ((kind='expense' and course_id is null and length(trim(item_name))>0)
     or (kind in ('google','meta') and course_id is not null))
);
create index cash_flow_items_workspace_day on public.cash_flow_items(workspace_id,event_date);
create index cash_flow_items_course on public.cash_flow_items(course_id,workspace_id);
alter table public.cash_flow_items enable row level security;
revoke all on public.cash_flow_items from public,anon,authenticated;
grant select,insert,update,delete on public.cash_flow_items to service_role;

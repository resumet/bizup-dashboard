create table public.instructor_directory_profiles (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  instructor_key text not null,
  name text, phone text, address text, email text,
  revision integer not null default 1 check (revision > 0),
  updated_by uuid references auth.users(id) on delete set null,
  primary key (workspace_id, instructor_key)
);
alter table public.instructor_directory_profiles enable row level security;
revoke all on public.instructor_directory_profiles from public, anon, authenticated;
grant select, insert, update on public.instructor_directory_profiles to service_role;

-- Return attribution facts only. A contact shared by multiple sources is ambiguous.
create function public.instructor_channel_facts(p_workspace_id uuid, p_course_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with course as (
    select id from public.courses where workspace_id = p_workspace_id and id = p_course_id
  ), snapshot as (
    select s.rows from public.course_free_students s join course c on c.id = s.course_id
  ), leads as materialized (
    select btrim(coalesce(a->>'inflowPath','')) as source, btrim(coalesce(a->>'mediaChannel','')) as medium,
      regexp_replace(a->>'phone','[^0-9]','','g') as phone, lower(btrim(a->>'email')) as email
    from snapshot cross join lateral jsonb_array_elements(rows) a
  ), contacts as (
    select k, jsonb_agg(distinct jsonb_build_array(source,medium)) as tags
    from leads cross join lateral (values
      (case when length(phone) >= 8 then 'p:' || phone end),
      (case when email like '%@%' then 'e:' || email end)
    ) as keys(k) where k is not null group by k
  ), attributed as (
    select o.id, o.status, o.payment_amount, o.refund_amount, o.current_amount, o.rs, o.ad_media, o.inflow_type,
      case when p.tags is not null and e.tags is not null and p.tags <> e.tags then null
        when jsonb_array_length(coalesce(p.tags,e.tags)) = 1 then coalesce(p.tags,e.tags)->0 end as lead
    from public.course_orders o join course c on c.id=o.course_id
    left join contacts p on p.k = 'p:' || regexp_replace(o.phone,'[^0-9]','','g')
    left join contacts e on e.k = 'e:' || lower(btrim(o.email))
  )
  select jsonb_build_object(
    'hasLeads',exists(select 1 from snapshot),
    'hasOrders',exists(select 1 from public.course_order_imports i join course c on c.id=i.course_id) or exists(select 1 from attributed),
    'leads',coalesce((select jsonb_agg(to_jsonb(t)) from (select source,medium,count(*) as count from leads group by source,medium) t),'[]'::jsonb),
    'orders',coalesce((select jsonb_agg(to_jsonb(a)) from attributed a),'[]'::jsonb)
  ) from course;
$$;
revoke all on function public.instructor_channel_facts(uuid,uuid) from public, anon, authenticated;
grant execute on function public.instructor_channel_facts(uuid,uuid) to service_role;

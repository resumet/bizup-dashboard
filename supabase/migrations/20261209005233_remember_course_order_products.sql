alter table public.courses add column order_matched_products text[] not null default '{}';

update public.courses c
set order_matched_products = saved.products
from (
  select course_id, array_agg(distinct product_name order by product_name) as products
  from public.course_orders
  group by course_id
) saved
where c.id = saved.course_id;

create function public.replace_matched_course_orders(
  p_course_id uuid, p_actor_id uuid, p_file_name text, p_rows jsonb,
  p_expected_products text[], p_products text[], p_course_name text
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_products text[];
  v_import_id uuid;
begin
  select order_matched_products into strict v_products
  from public.courses where id = p_course_id for update;
  if v_products is distinct from p_expected_products then
    raise exception 'Order product selection changed' using errcode = '40001';
  end if;
  if coalesce(cardinality(p_products), 0) = 0 then
    raise exception 'Empty order product selection';
  end if;

  v_import_id := public.replace_course_orders(p_course_id, p_actor_id, p_file_name, p_rows);
  update public.courses set order_matched_products = p_products, name = coalesce(p_course_name, name)
  where id = p_course_id and (order_matched_products <> p_products or (p_course_name is not null and name <> p_course_name));
  return v_import_id;
end;
$$;

revoke all on function public.replace_matched_course_orders(uuid, uuid, text, jsonb, text[], text[], text) from public, anon, authenticated;
grant execute on function public.replace_matched_course_orders(uuid, uuid, text, jsonb, text[], text[], text) to service_role;
notify pgrst, 'reload schema';

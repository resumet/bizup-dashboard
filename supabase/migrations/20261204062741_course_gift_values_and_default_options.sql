create function public.initial_paid_course_gifts(existing_gifts jsonb default '[]'::jsonb)
returns jsonb language sql volatile set search_path = '' as $$
  select existing_gifts || coalesce(jsonb_agg(jsonb_build_object(
    'id', gen_random_uuid(), 'name', '', 'format', 'PDF', 'valueWon', null
  ) order by n), '[]'::jsonb)
  from generate_series(jsonb_array_length(existing_gifts) + 1, 10) n;
$$;

alter table public.courses alter column paid_course_gifts set default public.initial_paid_course_gifts();

with seeded_options as (
  insert into public.course_options(course_id, sort_order, name, list_price, sale_price)
  select c.id, o.sort_order, o.name, o.list_price, o.sale_price
  from public.courses c
  cross join (values (0, '기본반', 3290000, 2790000), (1, '프리미엄반', 3990000, 3490000))
    as o(sort_order, name, list_price, sale_price)
  where not exists (select 1 from public.course_options existing where existing.course_id = c.id)
  returning course_id
)
update public.courses c
set paid_course_gifts = public.initial_paid_course_gifts(c.paid_course_gifts),
    course_info_revision = c.course_info_revision + 1
where jsonb_array_length(c.paid_course_gifts) < 10 or c.id in (select course_id from seeded_options);

alter table public.course_orders
  add column payment_completed_at timestamp(0) without time zone;

comment on column public.course_orders.payment_completed_at is '엑셀의 결제완료일시 (한국 현지 시각, 초 단위)';

create or replace function public.import_course_orders(
  p_course_id uuid,
  p_actor_id uuid,
  p_file_name text,
  p_rows jsonb
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_workspace_id uuid;
  v_import_id uuid;
begin
  select workspace_id into v_workspace_id from public.courses where id = p_course_id for update;
  if v_workspace_id is null or not exists (
    select 1 from public.workspace_members where workspace_id = v_workspace_id and user_id = p_actor_id
  ) then
    raise exception '주문 내역을 관리할 권한이 없습니다.';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception '주문 내역 형식이 올바르지 않습니다.';
  end if;
  if jsonb_array_length(p_rows) < 1 or jsonb_array_length(p_rows) > 10000 then
    raise exception '한 번에 1~10,000건을 저장할 수 있습니다.';
  end if;

  insert into public.course_order_imports(course_id, file_name, row_count, created_by)
  values (p_course_id, p_file_name, jsonb_array_length(p_rows), p_actor_id)
  returning id into v_import_id;

  insert into public.course_orders (
    course_id, record_key, product_name, option_name, member_name, phone, email,
    payment_amount, refund_amount, current_amount, status, payment_method, rs,
    ad_media, inflow_type, payment_id, order_id, payment_date, payment_completed_at, refund_date, import_id
  )
  select p_course_id, r.record_key, r.product_name, r.option_name, r.member_name, r.phone, r.email,
    r.payment_amount, r.refund_amount, r.current_amount, r.status, r.payment_method, r.rs,
    r.ad_media, r.inflow_type, r.payment_id, r.order_id, r.payment_date,
    case when item.value ? 'payment_completed_at' then nullif(item.value->>'payment_completed_at', '')::timestamp(0)
         when previous.payment_date = r.payment_date then previous.payment_completed_at end,
    r.refund_date, v_import_id
  from jsonb_array_elements(p_rows) as item(value)
  cross join lateral jsonb_to_record(item.value) as r(
    record_key text, product_name text, option_name text, member_name text, phone text, email text,
    payment_amount numeric, refund_amount numeric, current_amount numeric, status text,
    payment_method text, rs text, ad_media text, inflow_type text, payment_id text, order_id text,
    payment_date date, refund_date date
  )
  left join public.course_orders previous on previous.course_id = p_course_id and previous.record_key = r.record_key
  on conflict (course_id, record_key) do update set
    product_name = excluded.product_name, option_name = excluded.option_name,
    member_name = excluded.member_name, phone = excluded.phone, email = excluded.email,
    payment_amount = excluded.payment_amount, refund_amount = excluded.refund_amount,
    current_amount = excluded.current_amount, status = excluded.status,
    payment_method = excluded.payment_method, rs = excluded.rs, ad_media = excluded.ad_media,
    inflow_type = excluded.inflow_type, payment_id = excluded.payment_id, order_id = excluded.order_id,
    payment_date = excluded.payment_date, payment_completed_at = excluded.payment_completed_at,
    refund_date = excluded.refund_date,
    import_id = excluded.import_id, updated_at = now();
  return v_import_id;
end;
$$;

revoke all on function public.import_course_orders(uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.import_course_orders(uuid, uuid, text, jsonb) to service_role;

-- Keep the most recent ERP restore point per course. A consumed request stays
-- on its import receipt even after recovery so network retries cannot replay it.
alter table public.course_order_imports add column erp_request_id uuid unique;
create table public.erp_order_recovery (
  course_id uuid primary key references public.courses(id) on delete cascade,
  import_id uuid not null references public.course_order_imports(id) on delete cascade,
  file_name text not null,
  created_at timestamptz not null default now(),
  order_keys text[] not null,
  old_orders jsonb not null,
  selected_products text[] not null,
  old_job jsonb,
  old_enrollments jsonb not null,
  roster_changed boolean not null,
  roster_log_ids bigint[] not null,
  after_hash bytea not null
);
alter table public.erp_order_recovery enable row level security;
revoke all on public.erp_order_recovery from public, anon, authenticated;
grant select, insert, update, delete on public.erp_order_recovery to service_role;

-- Guard the imported orders and, when changed, both the original and new
-- roster versions. Refunds can modify a row in the original version in place.
create function public.erp_order_state_hash(p_course uuid, p_keys text[], p_floor int)
returns bytea language sql stable security invoker set search_path='' as $$
  select sha256(convert_to(jsonb_build_array(
    (select jsonb_agg(to_jsonb(o) order by o.id) from public.course_orders o
      where o.course_id=c.id and o.record_key=any(p_keys)),
    (select to_jsonb(j) from public.course_jobs j
      where p_floor is not null and j.course_id=c.id and j.is_order_roster),
    (select jsonb_agg(to_jsonb(e) order by e.id) from public.job_enrollments e
      join public.course_jobs j on j.id=e.job_id
      where j.course_id=c.id and j.is_order_roster and e.version>=p_floor)
  )::text,'UTF8')) from public.courses c where c.id=p_course
$$;
revoke all on function public.erp_order_state_hash(uuid,text[],int) from public, anon, authenticated;
grant execute on function public.erp_order_state_hash(uuid,text[],int) to service_role;

create function public.apply_erp_order_import(
  p_course_id uuid, p_actor_id uuid, p_request_id uuid, p_file_name text, p_rows jsonb,
  p_snapshot jsonb, p_expected_products text[], p_products text[], p_changes jsonb
) returns uuid language plpgsql security invoker set search_path='' as $$
declare
  c public.courses%rowtype; j public.course_jobs%rowtype; job_id_after uuid;
  touched text[]; old_orders jsonb; actual_changes jsonb; receipt uuid;
  roster_changed boolean := jsonb_array_length(p_changes)>0;
  log_ids bigint[] := '{}'; floor_version int;
begin
  select * into c from public.courses where id=p_course_id for update;
  if c.id is null or not exists (select 1 from public.workspace_members
    where workspace_id=c.workspace_id and user_id=p_actor_id) then raise insufficient_privilege; end if;
  if p_request_id is null or exists(select 1 from public.course_order_imports where erp_request_id=p_request_id)
    then raise exception 'ERP import already consumed' using errcode='40001'; end if;
  select * into j from public.course_jobs where course_id=c.id and is_order_roster for update;
  perform 1 from public.course_orders where course_id=c.id order by id for update;
  perform 1 from public.job_enrollments where job_id=j.id and version=j.latest_version order by id for update;
  if c.order_matched_products is distinct from p_expected_products or
    public.paid_roster_snapshot(c.id,p_actor_id) is distinct from p_snapshot then
    raise exception 'ERP preview is stale' using errcode='40001';
  end if;
  if coalesce(cardinality(p_products),0)=0 or exists (
    select 1 from jsonb_array_elements(p_rows) r where not ((r->>'product_name')=any(p_products)))
    then raise exception 'Invalid ERP product selection'; end if;
  if not roster_changed and not exists (
    select 1 from jsonb_array_elements(p_rows) r left join public.course_orders o
      on o.course_id=c.id and o.record_key=r->>'record_key'
    where o.id is null or not (to_jsonb(o) @> r)
  ) then
    -- No business change, so retain the last usable recovery point.
    raise exception 'ERP import unchanged' using errcode='02000';
  end if;
  select array_agg(r->>'record_key') into touched from jsonb_array_elements(p_rows) r;
  select coalesce(jsonb_agg(to_jsonb(o)),'[]') into old_orders
    from public.course_orders o where o.course_id=c.id and o.record_key=any(touched);
  receipt := public.import_course_orders(c.id,p_actor_id,p_file_name,p_rows);
  update public.course_order_imports set erp_request_id=p_request_id where id=receipt;
  if roster_changed then
    floor_version := coalesce(j.latest_version,0);
    -- Planning uses record keys for unpersisted orders. Resolve the committed
    -- UUIDs here, after upserting, without exposing a half-applied import.
    select jsonb_agg((x.item - 'recordKey') || jsonb_build_object('orderId',o.id) order by x.ord)
      into actual_changes from jsonb_array_elements(p_changes) with ordinality x(item,ord)
      join public.course_orders o on o.course_id=c.id and o.import_id=receipt and o.record_key=x.item->>'recordKey';
    if coalesce(jsonb_array_length(actual_changes),0)<>jsonb_array_length(p_changes) then
      raise exception 'Invalid ERP roster order'; end if;
    if exists(select 1 from jsonb_array_elements(actual_changes) ch where ch->>'kind'='remove') then
      job_id_after := public.apply_paid_roster_review(c.id,p_actor_id,public.paid_roster_snapshot(c.id,p_actor_id),actual_changes);
    else
      job_id_after := public.apply_paid_roster_changes(c.id,p_actor_id,public.paid_roster_snapshot(c.id,p_actor_id),actual_changes);
    end if;
    select coalesce(array_agg(a.id),'{}') into log_ids from public.audit_logs a
      where a.entity_id=job_id_after::text and a.entity_type='course_job' and a.event_type='course_job.orders_reconciled'
        and a.xmin=pg_current_xact_id()::xid;
  end if;
  insert into public.erp_order_recovery(course_id,import_id,file_name,order_keys,old_orders,selected_products,old_job,
      old_enrollments,roster_changed,roster_log_ids,after_hash)
    values(c.id,receipt,p_file_name,touched,old_orders,p_products,
      case when roster_changed and j.id is not null then to_jsonb(j) end,
      case when roster_changed then p_snapshot->'enrollments' else '[]' end,roster_changed,log_ids,
      public.erp_order_state_hash(c.id,touched,floor_version))
    on conflict(course_id) do update set import_id=excluded.import_id,file_name=excluded.file_name,created_at=now(),
      order_keys=excluded.order_keys,old_orders=excluded.old_orders,selected_products=excluded.selected_products,
      old_job=excluded.old_job,old_enrollments=excluded.old_enrollments,roster_changed=excluded.roster_changed,
      roster_log_ids=excluded.roster_log_ids,after_hash=excluded.after_hash;
  return receipt;
end;
$$;
revoke all on function public.apply_erp_order_import(uuid,uuid,uuid,text,jsonb,jsonb,text[],text[],jsonb) from public, anon, authenticated;
grant execute on function public.apply_erp_order_import(uuid,uuid,uuid,text,jsonb,jsonb,text[],text[],jsonb) to service_role;

create function public.restore_erp_order_import(p_course_id uuid,p_actor_id uuid,p_import_id uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare
  c public.courses%rowtype; b public.erp_order_recovery%rowtype; j public.course_jobs%rowtype;
  prior_job public.course_jobs%rowtype; floor_version int; added_enrollments uuid[];
  child record; in_use boolean;
begin
  select * into c from public.courses where id=p_course_id for update;
  if c.id is null or not exists (select 1 from public.workspace_members
    where workspace_id=c.workspace_id and user_id=p_actor_id) then raise insufficient_privilege; end if;
  select * into b from public.erp_order_recovery where course_id=c.id and import_id=p_import_id for update;
  if b.course_id is null then raise exception 'ERP restore point changed' using errcode='40001'; end if;
  if b.roster_changed then
    select * into prior_job from jsonb_populate_record(null::public.course_jobs,b.old_job);
    floor_version := coalesce(prior_job.latest_version,0);
    select * into j from public.course_jobs where course_id=c.id and is_order_roster for update;
  end if;
  perform 1 from public.course_orders where course_id=c.id and record_key=any(b.order_keys) order by id for update;
  perform 1 from public.job_enrollments where job_id=j.id and version>=floor_version order by id for update;
  if public.erp_order_state_hash(c.id,b.order_keys,floor_version) is distinct from b.after_hash then
    raise exception 'ERP import data changed' using errcode='40001';
  end if;
  if b.roster_changed then
    select coalesce(array_agg(e.id),'{}') into added_enrollments from public.job_enrollments e
      where e.job_id=j.id and e.version>=floor_version and not exists
        (select 1 from jsonb_to_recordset(b.old_enrollments) old(id uuid) where old.id=e.id);
    -- Never cascade-delete a message delivery or a later attachment/invite to
    -- a roster created by the ERP import. Locked parents prevent racing links.
    if exists(select 1 from public.message_recipients where enrollment_id=any(added_enrollments)) then
      raise exception 'ERP roster is in use' using errcode='40001'; end if;
    if prior_job.id is null then
      for child in select k.conrelid::regclass relation,a.attname col from pg_catalog.pg_constraint k
        join pg_catalog.pg_attribute a on a.attrelid=k.conrelid and a.attnum=k.conkey[1]
        where k.contype='f' and k.confrelid='public.course_jobs'::regclass
          and k.conrelid<>'public.job_enrollments'::regclass loop
        execute format('select exists(select 1 from %s where %I=$1)',child.relation,child.col) into in_use using j.id;
        if in_use then raise exception 'ERP roster is in use' using errcode='40001'; end if;
      end loop;
    end if;
    delete from public.job_enrollments where job_id=j.id and id=any(added_enrollments);
    if prior_job.id is null then
      delete from public.course_jobs where id=j.id;
    else
      update public.job_enrollments e set normalized_values=old.normalized_values
        from jsonb_to_recordset(b.old_enrollments) old(id uuid,normalized_values jsonb)
        where e.job_id=j.id and e.id=old.id and e.normalized_values is distinct from old.normalized_values;
      update public.course_jobs set latest_version=prior_job.latest_version, valid_count=prior_job.valid_count,
        default_course_name=prior_job.default_course_name,status=prior_job.status,updated_at=prior_job.updated_at
        where id=j.id;
    end if;
    -- Retain the audit trail, but reverted replacements no longer supersede
    -- old orders in paid_roster_snapshot's reconciliation query.
    update public.audit_logs set event_type='course_job.orders_reconciled_reverted'
      where id=any(b.roster_log_ids) and event_type='course_job.orders_reconciled';
  end if;
  delete from public.course_orders o where o.course_id=c.id and o.import_id=b.import_id and not exists
    (select 1 from jsonb_to_recordset(b.old_orders) old(id uuid) where old.id=o.id);
  update public.course_orders o set
    (product_name,option_name,member_name,phone,email,payment_amount,refund_amount,current_amount,status,
     payment_method,rs,ad_media,inflow_type,payment_id,order_id,payment_date,payment_completed_at,refund_date,import_id,updated_at) =
    (old.product_name,old.option_name,old.member_name,old.phone,old.email,old.payment_amount,old.refund_amount,old.current_amount,old.status,
     old.payment_method,old.rs,old.ad_media,old.inflow_type,old.payment_id,old.order_id,old.payment_date,old.payment_completed_at,old.refund_date,old.import_id,old.updated_at)
    from jsonb_populate_recordset(null::public.course_orders,b.old_orders) old where o.course_id=c.id and o.id=old.id;
  insert into public.audit_logs(workspace_id,actor_id,event_type,entity_type,entity_id,metadata)
    values(c.workspace_id,p_actor_id,'course.erp_order_import_restored','course',c.id::text,jsonb_build_object('importId',b.import_id));
  delete from public.erp_order_recovery where course_id=c.id;
end;
$$;
revoke all on function public.restore_erp_order_import(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.restore_erp_order_import(uuid,uuid,uuid) to service_role;
notify pgrst, 'reload schema';

-- Identity and class search terms stay inside the internal keyword index.
-- Only explicitly displayed fields participate. Snippets and worker inputs
-- keep their existing projections.
create function search_private.enrollment_identity_terms(v jsonb, phone text) returns text
language sql immutable parallel safe set search_path='' as $$
  select search_private.compact(regexp_replace(concat_ws(' ',v->>'studentName',v->>'customerName',v->>'email',
    case when search_private.uses_refund_snapshot(v) then v->>'refundStudentName' end,
    case when search_private.uses_refund_snapshot(v) then regexp_replace(v->>'refundStudentPhone','[^0-9]','','g') end,
    regexp_replace(phone,'[^0-9]','','g'),regexp_replace(v->>'studentPhone','[^0-9]','','g')),'(https?://|www\.)[^[:space:]"<>]+','','gi'))
    || case when coalesce(nullif(v->>'studentName',''),nullif(v->>'customerName',''),
      case when search_private.uses_refund_snapshot(v) then nullif(v->>'refundStudentName','') end) is null then chr(31)||'수강생' else '' end;
$$;

create function search_private.enrollment_class_fields(v jsonb) returns text[]
language sql immutable parallel safe set search_path='' as $$
  select array[case when jsonb_typeof(v->'courseName')='string' then v->>'courseName' end,
    case when jsonb_typeof(v->'optionName')='string' then v->>'optionName' end,
    case when jsonb_typeof(v->'memo')='string' then v->>'memo' end];
$$;
create function search_private.enrollment_class_terms(fields text[]) returns text
language sql immutable parallel safe set search_path='' as $$
  with clean as materialized (
    select pos,search_private.compact(search_private.webinar_search_text(value)) term
    from unnest(fields) with ordinality f(value,pos) where nullif(btrim(value),'') is not null
  )
  select coalesce(chr(31)||string_agg(term,chr(31) order by pos),'') from clean where term<>'';
$$;
revoke all on function search_private.enrollment_identity_terms(jsonb,text),search_private.enrollment_class_fields(jsonb),
  search_private.enrollment_class_terms(text[]) from public,anon,authenticated;
grant execute on function search_private.enrollment_identity_terms(jsonb,text),search_private.enrollment_class_fields(jsonb),
  search_private.enrollment_class_terms(text[]) to service_role;

create or replace function search_private.enrollment_keywords(v jsonb,phone text) returns text
language sql immutable parallel safe set search_path='' as $$
  select search_private.enrollment_identity_terms(v,phone)||search_private.enrollment_class_terms(search_private.enrollment_class_fields(v));
$$;

-- Most versions share a small set of course/option/memo combinations. During
-- backfill and daily repair, redact each distinct combination just once.
create or replace function search_private.reconcile_enrollment_terms() returns void
language sql volatile security definer set search_path='' as $$
  with entries as materialized (
    select id,search_private.enrollment_identity_terms(normalized_values,normalized_phone) identity_terms,
      search_private.enrollment_class_fields(normalized_values) fields
    from public.job_enrollments order by id for share skip locked
  ), contexts as materialized (
    select fields,search_private.enrollment_class_terms(fields) terms from (select distinct fields from entries) unique_fields
  )
  insert into search_private.enrollment_terms as t(enrollment_id,keywords)
    select e.id,e.identity_terms||c.terms from entries e join contexts c using(fields)
    on conflict(enrollment_id) do update set keywords=excluded.keywords where t.keywords is distinct from excluded.keywords;
$$;
select search_private.reconcile_enrollment_terms();

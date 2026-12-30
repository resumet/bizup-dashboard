-- Keep the original order and all non-phone fields in imported rosters.
create function pg_temp.free_mobile(p text) returns text language sql immutable strict as $$
  select case when p ~ '^[+0-9 ().-]+$' and digits ~ '^((0082|82)?0?10[0-9]{8})$'
    then '010-' || substring(right(digits,8),1,4) || '-' || right(digits,4)
    else p end
  from (select regexp_replace(p, '[^0-9]', '', 'g') as digits) d
$$;

update public.course_ad_applications set phone = pg_temp.free_mobile(phone)
  where phone <> pg_temp.free_mobile(phone);
update public.course_free_students c set rows = (
  select jsonb_agg(case when jsonb_typeof(r->'phone')='string' and r->>'phone' <> pg_temp.free_mobile(r->>'phone')
    then jsonb_set(r,'{phone}',to_jsonb(pg_temp.free_mobile(r->>'phone'))) else r end order by i)
  from jsonb_array_elements(c.rows) with ordinality a(r,i)
) where exists (
  select from jsonb_array_elements(c.rows) r where jsonb_typeof(r->'phone')='string' and r->>'phone' <> pg_temp.free_mobile(r->>'phone')
);
drop function pg_temp.free_mobile(text);

create function personnel_private.match_paid_roster_employees(p_workspace_id uuid, p_candidates jsonb)
returns integer[] language sql stable security definer set search_path = '' as $$
  with contacts(candidate_index, name, phone) as (
    select null::integer, e.name, e.phone
    from personnel_private.employees e
    where e.workspace_id = p_workspace_id and e.status = 'employed'
    union all
    select (c.ordinality - 1)::integer, c.contact->>'name', c.contact->>'phone'
    from jsonb_array_elements(p_candidates) with ordinality as c(contact, ordinality)
    where jsonb_typeof(c.contact->'name') = 'string' and jsonb_typeof(c.contact->'phone') = 'string'
  ), normalized as (
    select candidate_index,
      lower(regexp_replace(normalize(name, NFKC), U&'[[:space:]\1680\2028\2029\FEFF]+', '', 'g')) as name_key,
      regexp_replace(normalize(phone, NFKC), U&'[[:space:]\1680\2028\2029\FEFF().-]+', '', 'g') as phone
    from contacts
  ), phone_numbers as (
    select candidate_index, name_key,
      case
        when phone ~ '^(\+?82|0082)' then regexp_replace(phone, '^(\+?82|0082)0?', '0')
        when phone ~ '^10[0-9]{8}$' then '0' || phone
        else phone
      end as phone_key
    from normalized
    where name_key <> '' and name_key !~ '[*•●]' and name_key !~ '^[-—]+$'
  ), identities as (
    select candidate_index, name_key, phone_key
    from phone_numbers
    where phone_key ~ '^(010[0-9]{8}|01[16789][0-9]{7,8}|02[0-9]{7,8}|0[3-8][0-9]{8,9}|050[0-9]{9})$'
       or phone_key ~ '^\+[1-9][0-9]{7,14}$'
  )
  select coalesce(array_agg(c.candidate_index order by c.candidate_index), '{}'::integer[])
  from identities c
  where c.candidate_index is not null and exists (
    select 1 from identities e
    where e.candidate_index is null and e.name_key = c.name_key and e.phone_key = c.phone_key
  );
$$;
revoke all on function personnel_private.match_paid_roster_employees(uuid, jsonb) from public, anon, authenticated;
grant execute on function personnel_private.match_paid_roster_employees(uuid, jsonb) to service_role;

create function public.match_paid_roster_employees(p_workspace_id uuid, p_candidates jsonb)
returns integer[] language sql stable security invoker set search_path = '' as $$
  select personnel_private.match_paid_roster_employees(p_workspace_id, p_candidates);
$$;
revoke all on function public.match_paid_roster_employees(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.match_paid_roster_employees(uuid, jsonb) to service_role;

notify pgrst, 'reload schema';

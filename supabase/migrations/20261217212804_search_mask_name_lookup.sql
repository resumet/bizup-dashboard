-- This expression index follows source inserts, updates and deletes in the
-- same transaction. Its key size stays bounded even for long imported titles.
create index search_free_name_prefix on search_private.chunks
  (workspace_id, left(search_private.embedding_name_key(title),2))
  where kind='free';

create or replace function public.search_embedding_mask_names(p_workspace uuid, p_text text)
returns text[] language sql stable security invoker set search_path='' as $$
  with input as materialized (
    select search_private.embedding_name_key(p_text) needle
  ), prefixes(prefix) as (
    -- A matching name's first one or two normalized characters must occur
    -- consecutively in the normalized query. Include empty normalized names.
    select ''::text
    union
    select substr(i.needle,pos,n)
    from input i cross join lateral generate_series(1,char_length(i.needle)) pos
      cross join (values(1),(2)) lengths(n)
  ), names(name) as (
    select n from public.courses c cross join lateral unnest(array[c.instructor_name,c.instructor_nickname]) n
      where c.workspace_id=p_workspace
    union all select n from public.instructor_directory_profiles p
      cross join lateral unnest(array[p.name,p.instructor_key]) n where p.workspace_id=p_workspace
    union all select i.answers->>'realName' from public.instructor_intakes i where i.workspace_id=p_workspace
    union all select person->>'name' from jsonb_array_elements(public.personnel_directory(p_workspace)) person
    union all select k.title from search_private.chunks k
      where p_text is null and k.workspace_id=p_workspace and k.kind='free'
    union all select k.title from search_private.chunks k
      where p_text is not null and k.workspace_id=p_workspace and k.kind='free'
        and left(search_private.embedding_name_key(k.title),2) = any(array(select prefix from prefixes))
    union all select n from public.course_jobs j join public.job_enrollments e on e.job_id=j.id and e.version=j.latest_version
      cross join lateral unnest(array[e.normalized_values->>'customerName',e.normalized_values->>'studentName',
        case when search_private.uses_refund_snapshot(e.normalized_values) then e.normalized_values->>'refundStudentName' end]) n
      where j.workspace_id=p_workspace
  ), distinct_names as materialized (
    select distinct btrim(name) name from names where nullif(btrim(name),'') is not null
  )
  select coalesce(array_agg(name order by name),'{}'::text[]) from distinct_names
  where p_text is null or strpos((select needle from input),search_private.embedding_name_key(name))>0;
$$;

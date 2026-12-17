-- Match the embedding input normalizer's Unicode whitespace and format characters.
create function search_private.embedding_name_key(value text) returns text
language sql immutable parallel safe set search_path='' as $$
  select regexp_replace(lower(normalize(value,NFKC)), '[\u0009-\u000d\u0020\u00a0\u00ad\u0600-\u0605\u061c\u06dd\u070f\u0890-\u0891\u08e2\u1680\u180e\u2000-\u200f\u2028-\u202f\u205f-\u2064\u2066-\u206f\u3000\ufeff\ufff9-\ufffb\U000110bd\U000110cd\U00013430-\U0001343f\U0001bca0-\U0001bca3\U0001d173-\U0001d17a\U000e0001\U000e0020-\U000e007f]','','g');
$$;
revoke all on function search_private.embedding_name_key(text) from public,anon,authenticated;
grant execute on function search_private.embedding_name_key(text) to service_role;

-- The worker reads this dictionary once per batch. A live query receives only
-- matching names, after workspace eligibility and vector readiness are checked.
create function public.search_embedding_mask_names(p_workspace uuid, p_text text)
returns text[] language sql stable security invoker set search_path='' as $$
  with names(name) as (
    select n from public.courses c cross join lateral unnest(array[c.instructor_name,c.instructor_nickname]) n
      where c.workspace_id=p_workspace
    union all select n from public.instructor_directory_profiles p
      cross join lateral unnest(array[p.name,p.instructor_key]) n where p.workspace_id=p_workspace
    union all select i.answers->>'realName' from public.instructor_intakes i where i.workspace_id=p_workspace
    union all select person->>'name' from jsonb_array_elements(public.personnel_directory(p_workspace)) person
    union all select k.title from search_private.chunks k where k.workspace_id=p_workspace and k.kind='free'
    union all select n from public.course_jobs j join public.job_enrollments e on e.job_id=j.id and e.version=j.latest_version
      cross join lateral unnest(array[e.normalized_values->>'customerName',e.normalized_values->>'studentName',
        case when search_private.uses_refund_snapshot(e.normalized_values) then e.normalized_values->>'refundStudentName' end]) n
      where j.workspace_id=p_workspace
  ), distinct_names as materialized (
    select distinct btrim(name) name from names where nullif(btrim(name),'') is not null
  )
  select coalesce(array_agg(name order by name),'{}'::text[]) from distinct_names
  where p_text is null or strpos(search_private.embedding_name_key(p_text),search_private.embedding_name_key(name))>0;
$$;
revoke all on function public.search_embedding_mask_names(uuid,text) from public,anon,authenticated;
grant execute on function public.search_embedding_mask_names(uuid,text) to service_role;

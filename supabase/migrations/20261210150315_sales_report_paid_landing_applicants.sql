create function public.paid_landing_applicant_count(public.course_free_students)
returns integer
language sql immutable strict security invoker
set search_path = ''
as $$
  select case
    when count(*) = 0 then 0
    when count(*) filter (where source <> '' and medium <> '') = 0 then null
    else (count(*) filter (where source = '그로스임팩트' and medium in ('구글', '메타')))::integer
  end
  from (
    select regexp_replace(applicant->>'inflowPath', '[[:space:]]+', '', 'g') as source,
           regexp_replace(applicant->>'mediaChannel', '[[:space:]]+', '', 'g') as medium
    from jsonb_array_elements(($1).rows) as applicant
  ) tags;
$$;

revoke all on function public.paid_landing_applicant_count(public.course_free_students) from public, anon, authenticated;
grant execute on function public.paid_landing_applicant_count(public.course_free_students) to service_role;
notify pgrst, 'reload schema';

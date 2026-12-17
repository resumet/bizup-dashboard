-- Keep the profile projection separate from account settings, financial
-- answers, candidate contact details, media paths and sharing credentials.
create function search_private.intake_profile_text(a jsonb) returns text
language plpgsql immutable parallel safe set search_path='' as $$
declare body text; private_value text;
begin
  select string_agg(btrim(a->>field),chr(10) order by position) into body
    from unnest(array['lectureItem','instructorCareer','courseContentIntroduction',
      'fieldStrengths','differentiators','recommendedAudience']) with ordinality fields(field,position)
    where jsonb_typeof(a->field)='string' and nullif(btrim(a->>field),'') is not null;
  if body is null then return ''; end if;
  -- Also remove known private values if the author pasted them into the bio.
  for private_value in
    select btrim(a->>field) from unnest(array['residence','instagramAccountId',
      'instagramAccountPassword','infokLinkId','infokLinkPassword','twoFactorSecurity']) field
    where jsonb_typeof(a->field)='string' and nullif(btrim(a->>field),'') is not null
    order by length(btrim(a->>field)) desc
  loop
    body:=replace(body,private_value,' ');
  end loop;
  return regexp_replace(body,'[a-fA-F0-9]{48,}',' ','g');
end;
$$;

create function search_private.intake_profile_names(a jsonb) returns text[]
language sql immutable parallel safe set search_path='' as $$
  select coalesce(array_agg(distinct name order by name),'{}'::text[]) from (
    select a->>'realName' as name union all select a->>'nickname'
    union all select n from jsonb_array_elements(case when jsonb_typeof(a->'availableStudentCandidates')='array'
      then a->'availableStudentCandidates' else '[]'::jsonb end) candidate
      cross join lateral unnest(array[candidate->>'name',candidate->>'nickname']) n
  ) names where nullif(btrim(name),'') is not null;
$$;

revoke all on function search_private.intake_profile_text(jsonb), search_private.intake_profile_names(jsonb) from public,anon,authenticated;
grant execute on function search_private.intake_profile_text(jsonb), search_private.intake_profile_names(jsonb) to service_role;

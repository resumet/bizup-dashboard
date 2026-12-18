-- The trusted writer supplies the text and the hashes of both parser input and output.
alter table public.workspace_guide_pages add column html_visible_text text;

create function search_private.validate_guide_visible_text() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.html_visible_text is not null and (
    new.editor_mode <> 'html' or new.html_source is null or
    new.html_search_fingerprint is distinct from
      encode(sha256(convert_to(new.html_source,'UTF8')),'hex') || ':' ||
      encode(sha256(convert_to(new.html_visible_text,'UTF8')),'hex')
  ) then
    new.html_visible_text := null;
  end if;
  return new;
end $$;
revoke all on function search_private.validate_guide_visible_text() from public,anon,authenticated;
create trigger validate_guide_visible_text before insert or update of html_source,html_visible_text,html_search_fingerprint,editor_mode
  on public.workspace_guide_pages for each row execute function search_private.validate_guide_visible_text();

-- Compare the actual source as well as the edit version: older writers can leave version unchanged.
create function public.repair_guide_search_body(p_id uuid,p_version integer,p_fingerprint text,p_visible_text text)
returns boolean language sql volatile security invoker set search_path='' as $$
  with repaired as (
    update public.workspace_guide_pages g
    set html_search_fingerprint=p_fingerprint,html_visible_text=p_visible_text
    where g.id=p_id and g.version=p_version and g.editor_mode='html' and g.html_visible_text is null
      and p_visible_text is not null and p_fingerprint=
        encode(sha256(convert_to(g.html_source,'UTF8')),'hex') || ':' ||
        encode(sha256(convert_to(p_visible_text,'UTF8')),'hex')
    returning 1
  ) select exists(select from repaired);
$$;
revoke all on function public.repair_guide_search_body(uuid,integer,text,text) from public,anon,authenticated;
grant execute on function public.repair_guide_search_body(uuid,integer,text,text) to service_role;

create or replace function search_private.source_chunks(k text, parent uuid) returns setof search_private.chunks
language plpgsql stable security invoker set search_path = '' as $$
declare w uuid; heading text; body text; parsed_html boolean := false;
begin
  if k='free' then
    return query
    select c.workspace_id,k,c.id,n::integer,0,search_private.plain(a->>'username'),
      search_private.compact(search_private.plain(concat_ws(' ',a->>'username',a->>'email',
        regexp_replace(a->>'phone','[^0-9]','','g'))))
    from public.course_free_students f join public.courses c on c.id=f.course_id
      cross join lateral jsonb_array_elements(f.rows) with ordinality as applicant(a,n)
    where f.course_id=parent;
    return;
  elsif k='guide' then
    select workspace_id,title,case when editor_mode='html' then html_visible_text else search_private.editor_text(content) end, editor_mode='html'
      into w,heading,body,parsed_html from public.workspace_guide_pages where id=parent;
  elsif k='document' then
    select workspace_id,title,search_private.editor_text(content) into w,heading,body
      from public.course_documents where id=parent and deleted_at is null;
  elsif k='contract' then
    select d.workspace_id,d.title,concat_ws(' ','계약서',d.instructor_name,d.lecture_name,d.template_name,
      search_private.editor_text(d.rendered_content)) into w,heading,body
    from public.instructor_contracts d where d.id=parent;
  elsif k='trip' then
    select d.workspace_id,d.title,concat_ws(' ','출장보고서',d.author_name,d.final_cost::text,
      d.document->>'name',d.document->>'destination',d.document->>'from',d.document->>'until',
      d.document->>'writtenOn',d.document->>'companions',d.document->>'instructor',
      d.document->>'purpose',d.document->>'otherPurpose',
      case when d.payment_completed then '지급완료' else '미지급' end,
      (select string_agg(r->>'label',' ') from jsonb_array_elements(d.document->'receipts') r))
      into w,heading,body from public.business_trip_reports d where d.id=parent;
  elsif k='note' then
    select workspace_id,summary,search_text into w,heading,body from public.workspace_notes where id=parent;
  end if;
  if w is null then return; end if;
  heading := search_private.plain(heading);
  -- The parser has already decoded literal text such as &lt;신청&gt;.
  body := search_private.compact(case when parsed_html then
    regexp_replace(coalesce(body,''),'(https?://|www\.)[^[:space:]"<>]+',' ','gi')
    else search_private.plain(body) end);
  return query
  select w,k,parent,0,n,heading,search_private.compact(heading) || ' ' || substr(body,1+n*1024,1174)
  from generate_series(0,greatest(0,(length(body)-1)/1024)) n;
end;
$$;

-- Withdraw legacy raw-HTML terms immediately, including from pre-existing guides.
do $$ declare entry record;
begin
  for entry in select id from public.workspace_guide_pages where editor_mode='html' order by id for share loop
    perform search_private.refresh_source('guide',entry.id);
  end loop;
end $$;

-- Index the same visible rich-text runs used by the semantic document reader.
create or replace function search_private.source_chunks(k text, parent uuid) returns setof search_private.chunks
language plpgsql stable security invoker set search_path = '' as $$
declare w uuid; heading text; body text;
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
    select workspace_id,title,case when editor_mode='html' then html_source else search_private.editor_text(content) end
      into w,heading,body from public.workspace_guide_pages where id=parent;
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
  body := search_private.compact(search_private.plain(body));
  return query
  select w,k,parent,0,n,heading,search_private.compact(heading) || ' ' || substr(body,1+n*1024,1174)
  from generate_series(0,greatest(0,(length(body)-1)/1024)) n;
end;
$$;

-- Serialize the backfill with edits to each original. New rows use the same trigger.
do $$
declare entry record;
begin
  for entry in select id from public.course_documents where deleted_at is null order by id for share loop
    perform search_private.refresh_source('document',entry.id);
  end loop;
  for entry in select id from public.workspace_guide_pages where editor_mode is distinct from 'html' order by id for share loop
    perform search_private.refresh_source('guide',entry.id);
  end loop;
  for entry in select id from public.instructor_contracts order by id for share loop
    perform search_private.refresh_source('contract',entry.id);
  end loop;
end $$;

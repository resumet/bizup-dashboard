-- The trusted guide writer supplies hashes of both the HTML source and the
-- visible text produced by the worker's parser. Older writers omit this field.
alter table public.workspace_guide_pages add column html_search_fingerprint text
  check (html_search_fingerprint is null or html_search_fingerprint ~ '^[0-9a-f]{64}:[0-9a-f]{64}$');

create function search_private.raw_semantic_digest(o search_private.semantic_origin_inputs) returns bytea
language sql immutable set search_path='' as $$
  select sha256(convert_to(jsonb_build_array(o.body,o.identifiers,o.format,o.title)::text,'UTF8'));
$$;
revoke all on function search_private.raw_semantic_digest(search_private.semantic_origin_inputs) from public,anon,authenticated;

create or replace function search_private.semantic_source_digest(o search_private.semantic_origin_inputs) returns bytea
language plpgsql stable set search_path='' as $$
declare fingerprint text;
begin
  if o.kind='guide' and o.format='html' then
    select g.html_search_fingerprint into fingerprint from public.workspace_guide_pages g
      where g.id=o.source_id and g.workspace_id=o.workspace_id;
    if fingerprint is not null and split_part(fingerprint,':',1)=encode(sha256(convert_to(o.body,'UTF8')),'hex') then
      return sha256(convert_to(jsonb_build_array(split_part(fingerprint,':',2),o.identifiers,'visible-html-v1',o.title)::text,'UTF8'));
    end if;
  end if;
  return search_private.raw_semantic_digest(o);
end;
$$;

-- Check the same projection as reconciliation before replacing a generation.
-- Deleting the old row cascades its worker leases and completed model versions.
create or replace function search_private.sync_semantic_source() returns trigger
language plpgsql security definer set search_path='' set plan_cache_mode='force_custom_plan' as $$
declare source_kind text:=tg_argv[0]; next_digest bytea; raw_html_digest bytea; existing search_private.semantic_sources;
begin
  -- Serialize the read/replace decision with the daily registry repair.
  lock table search_private.semantic_sources in row exclusive mode;
  if tg_op='DELETE' then
    delete from search_private.semantic_sources where kind=source_kind and source_id=old.id;
    return null;
  end if;
  if tg_op='UPDATE' then
    if old.id<>new.id then
      delete from search_private.semantic_sources where kind=source_kind and source_id=old.id;
    end if;
  end if;
  select search_private.semantic_source_digest(o),
    case when o.kind='guide' and o.format='html' then search_private.raw_semantic_digest(o) end
    into next_digest,raw_html_digest from search_private.semantic_origin_inputs o
    where o.kind=source_kind and o.source_id=new.id and o.workspace_id=new.workspace_id;
  select s.* into existing from search_private.semantic_sources s where s.kind=source_kind and s.source_id=new.id;
  if existing.workspace_id=new.workspace_id then
    if existing.source_digest=next_digest then return null; end if;
    -- Backfilling a visible-text fingerprint for the identical raw input does
    -- not invalidate an embedding or interrupt a worker already processing it.
    if existing.source_digest=raw_html_digest and next_digest is not null then
      update search_private.semantic_sources set source_digest=next_digest where generation=existing.generation;
      return null;
    end if;
  end if;
  if existing.generation is not null then
    delete from search_private.semantic_sources where generation=existing.generation;
  end if;
  if next_digest is not null then
    insert into search_private.semantic_sources(kind,source_id,workspace_id) values(source_kind,new.id,new.workspace_id);
  end if;
  return null;
end;
$$;

drop trigger semantic_document_lifecycle on public.course_documents;
drop trigger semantic_document_change on public.course_documents;
create trigger semantic_document_change after insert or delete or update of id,workspace_id,course_id,title,content,instructor_name,deleted_at
  on public.course_documents for each row execute function search_private.sync_semantic_source('document');
drop trigger semantic_guide_lifecycle on public.workspace_guide_pages;
drop trigger semantic_guide_change on public.workspace_guide_pages;
create trigger semantic_guide_change after insert or delete or update of id,workspace_id,title,content,editor_mode,html_source,html_search_fingerprint,created_by_name,updated_by_name
  on public.workspace_guide_pages for each row execute function search_private.sync_semantic_source('guide');
drop trigger semantic_intake_lifecycle on public.instructor_intakes;
drop trigger semantic_intake_change on public.instructor_intakes;
create trigger semantic_intake_change after insert or delete or update of id,workspace_id,answers
  on public.instructor_intakes for each row execute function search_private.sync_semantic_source('intake');
drop function search_private.sync_semantic_document();
drop function search_private.sync_semantic_intake();

notify pgrst,'reload schema';

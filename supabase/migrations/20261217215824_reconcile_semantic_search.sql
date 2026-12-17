-- The worker and the daily audit read exactly the same eligible source fields.
-- This view is private and stores no original text.
create view search_private.semantic_origin_inputs with (security_invoker=true) as
  select 'course'::text kind, c.id source_id, c.workspace_id,
    concat_ws(chr(10),c.name,c.course_differentiation) body,
    array[c.instructor_name,c.instructor_nickname] identifiers,'text'::text format,''::text title
  from public.courses c
  union all select 'event',e.id,e.workspace_id,concat_ws(chr(10),e.title,e.event_date,e.notes),
    array[]::text[],'text','' from public.shared_calendar_events e
  union all select 'note',n.id,n.workspace_id,n.search_text,array[n.author_name],'text','' from public.workspace_notes n
  union all select 'guide',g.id,g.workspace_id,
    case when g.editor_mode='html' then g.html_source else search_private.editor_text(g.content) end,
    array[g.created_by_name,g.updated_by_name],case when g.editor_mode='html' then 'html' else 'text' end,g.title
    from public.workspace_guide_pages g
  union all select 'document',d.id,d.workspace_id,search_private.editor_text(d.content),array[d.instructor_name],'text',d.title
    from public.course_documents d join public.courses c on c.id=d.course_id and c.workspace_id=d.workspace_id where d.deleted_at is null
  union all select 'intake',i.id,i.workspace_id,p.body,search_private.intake_profile_names(i.answers),'text',''
    from public.instructor_intakes i cross join lateral (select search_private.intake_profile_text(i.answers) body) p
    where nullif(btrim(p.body),'') is not null;
revoke all on search_private.semantic_origin_inputs from public,anon,authenticated;
grant select on search_private.semantic_origin_inputs to service_role;

create or replace function search_private.semantic_input(p_generation uuid)
returns table(body text,identifiers text[],format text,title text)
language sql stable security invoker set search_path='' as $$
  select o.body,o.identifiers,o.format,o.title from search_private.semantic_sources s
  join search_private.semantic_origin_inputs o using(kind,source_id,workspace_id) where s.generation=p_generation;
$$;

create function search_private.semantic_source_digest(o search_private.semantic_origin_inputs) returns bytea
language sql immutable set search_path='' as $$
  select sha256(convert_to(jsonb_build_array(o.body,o.identifiers,o.format,o.title)::text,'UTF8'));
$$;
revoke all on function search_private.semantic_source_digest(search_private.semantic_origin_inputs) from public,anon,authenticated;

alter table search_private.semantic_sources add column source_digest bytea;
create function search_private.stamp_semantic_source() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  select search_private.semantic_source_digest(o) into new.source_digest
    from search_private.semantic_origin_inputs o where (o.kind,o.source_id,o.workspace_id)=(new.kind,new.source_id,new.workspace_id);
  if not found then return null; end if;
  return new;
end;
$$;
revoke all on function search_private.stamp_semantic_source() from public,anon,authenticated;
create trigger semantic_source_fingerprint before insert on search_private.semantic_sources
  for each row execute function search_private.stamp_semantic_source();

-- A move can revoke or restore visibility of linked documents without updating
-- the documents themselves. Keep their registry entries in sync in this transaction.
create function search_private.sync_moved_course_documents() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  delete from search_private.semantic_sources s using public.course_documents d
    where s.kind='document' and s.source_id=d.id and d.course_id=new.id and d.workspace_id<>new.workspace_id;
  insert into search_private.semantic_sources(kind,source_id,workspace_id)
    select 'document',d.id,d.workspace_id from public.course_documents d
    where d.course_id=new.id and d.workspace_id=new.workspace_id and d.deleted_at is null
    on conflict(kind,source_id) do nothing;
  return null;
end;
$$;
revoke all on function search_private.sync_moved_course_documents() from public,anon,authenticated;
create trigger semantic_moved_course_documents after update of workspace_id on public.courses
  for each row when(old.workspace_id is distinct from new.workspace_id) execute function search_private.sync_moved_course_documents();

-- Fingerprint ordered binary vectors, including their positions. Fixed-size
-- per-chunk hashes keep the aggregate small regardless of vector dimensions.
create function search_private.vector_chunk_stamp(p_position int, embedding extensions.vector) returns bytea
language sql immutable strict parallel safe set search_path='' as $$
  select int4send(p_position)||sha256(extensions.vector_send(embedding));
$$;
revoke all on function search_private.vector_chunk_stamp(int,extensions.vector) from public,anon,authenticated;
grant execute on function search_private.vector_chunk_stamp(int,extensions.vector) to service_role;

alter table search_private.semantic_versions add column chunk_count int, add column chunk_digest bytea;
create view search_private.semantic_vector_manifests with (security_invoker=true) as
  select v.generation,v.model,v.dimensions,count(c.chunk_index)::int chunk_count,
    sha256(coalesce(string_agg(search_private.vector_chunk_stamp(c.chunk_index,c.embedding),''::bytea order by c.chunk_index),''::bytea)) chunk_digest,
    coalesce(min(c.chunk_index)=0 and max(c.chunk_index)=count(c.chunk_index)-1,true) contiguous
  from search_private.semantic_versions v left join search_private.semantic_vectors c using(generation,model,dimensions)
  group by v.generation,v.model,v.dimensions;
revoke all on search_private.semantic_vector_manifests from public,anon,authenticated;

create or replace function public.save_search_vectors(p_generation uuid,p_model text,p_dimensions int,p_vectors jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  perform 1 from search_private.semantic_sources where generation=p_generation for update;
  if not found then return false; end if;
  if p_vectors is null or jsonb_typeof(p_vectors)<>'array' then raise exception 'Expected an array of vectors'; end if;
  delete from search_private.semantic_versions where generation=p_generation and model=p_model and dimensions=p_dimensions;
  with chunks as materialized (
    select (n-1)::int pos,v::text::extensions.vector embedding
      from jsonb_array_elements(p_vectors) with ordinality x(v,n)
  ), version as (
    insert into search_private.semantic_versions(generation,model,dimensions,chunk_count,chunk_digest)
      select p_generation,p_model,p_dimensions,count(*)::int,
        sha256(coalesce(string_agg(search_private.vector_chunk_stamp(pos,embedding),''::bytea order by pos),''::bytea)) from chunks
      returning generation,model,dimensions
  ) insert into search_private.semantic_vectors(generation,model,dimensions,chunk_index,embedding)
    select v.generation,v.model,v.dimensions,c.pos,c.embedding from version v cross join chunks c;
  return true;
end;
$$;

create function search_private.reconcile_semantic_sources() returns table(restored int,removed int,requeued int)
language plpgsql volatile security definer set search_path='' as $$
declare item record;
begin
  -- Workers hold a row lock only during their DB calls. Source triggers finish
  -- before our snapshot or update the repaired registry after this transaction.
  -- Ordinary searches can continue reading while repairs are committed.
  lock table search_private.semantic_sources in exclusive mode;
  restored:=0;
  delete from search_private.semantic_sources s where not exists(
    select from search_private.semantic_origin_inputs o where o.kind=s.kind and o.source_id=s.source_id);
  get diagnostics removed=row_count;
  for item in
    select o.kind,o.source_id,o.workspace_id from search_private.semantic_origin_inputs o
    left join search_private.semantic_sources s using(kind,source_id)
    where s.workspace_id is distinct from o.workspace_id or s.source_digest is distinct from search_private.semantic_source_digest(o)
  loop
    delete from search_private.semantic_sources where kind=item.kind and source_id=item.source_id;
    insert into search_private.semantic_sources(kind,source_id,workspace_id) values(item.kind,item.source_id,item.workspace_id);
    restored:=restored+1;
  end loop;
  with broken as (
    delete from search_private.semantic_versions v using search_private.semantic_vector_manifests a
      where (v.generation,v.model,v.dimensions)=(a.generation,a.model,a.dimensions)
      and (not a.contiguous or (v.chunk_count,v.chunk_digest) is distinct from (a.chunk_count,a.chunk_digest))
      returning v.generation,v.model,v.dimensions
  ), cleared as (
    delete from search_private.semantic_leases l using broken b
      where (l.generation,l.model,l.dimensions)=(b.generation,b.model,b.dimensions)
  ) select count(*)::int into requeued from broken;
  return next;
end;
$$;
revoke all on function search_private.reconcile_semantic_sources() from public,anon,authenticated,service_role;

-- Establish the initial baseline without invalidating existing work just
-- because the fingerprint columns are new.
update search_private.semantic_sources s set source_digest=search_private.semantic_source_digest(o)
  from search_private.semantic_origin_inputs o where (o.kind,o.source_id,o.workspace_id)=(s.kind,s.source_id,s.workspace_id);
update search_private.semantic_versions v set chunk_count=a.chunk_count,chunk_digest=a.chunk_digest
  from search_private.semantic_vector_manifests a where (a.generation,a.model,a.dimensions)=(v.generation,v.model,v.dimensions);
select * from search_private.reconcile_semantic_sources();
alter table search_private.semantic_sources alter column source_digest set not null;
alter table search_private.semantic_versions alter column chunk_count set not null, alter column chunk_digest set not null;

do $$
begin
  if to_regprocedure('cron.schedule(text,text,text)') is not null then
    perform cron.schedule('bizup-search-semantic-reconcile','55 18 * * *','select * from search_private.reconcile_semantic_sources()');
  end if;
end;
$$;

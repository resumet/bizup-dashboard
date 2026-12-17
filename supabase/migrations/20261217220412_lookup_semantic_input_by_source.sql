-- Resolve the indexed source identity before opening its branch of the view.
-- A join against the entire UNION can render every document for one generation.
create or replace function search_private.semantic_input(p_generation uuid)
returns table(body text,identifiers text[],format text,title text)
language plpgsql stable security invoker set search_path='' set plan_cache_mode='force_custom_plan' as $$
declare origin record;
begin
  select s.kind,s.source_id,s.workspace_id into origin from search_private.semantic_sources s
    where s.generation=p_generation;
  if not found then return; end if;
  return query select o.body,o.identifiers,o.format,o.title from search_private.semantic_origin_inputs o
    where o.kind=origin.kind and o.source_id=origin.source_id and o.workspace_id=origin.workspace_id;
end;
$$;

alter function search_private.stamp_semantic_source() set plan_cache_mode='force_custom_plan';

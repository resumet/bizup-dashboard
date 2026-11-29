create table public.course_document_pdf_assets (
  document_id uuid not null references public.course_documents(id) on delete cascade,
  job_id uuid not null,
  asset text not null,
  block_ids text[] not null,
  is_public boolean not null,
  primary key (document_id, job_id, asset)
);

alter table public.course_document_pdf_assets enable row level security;
revoke all on public.course_document_pdf_assets from public, anon, authenticated;
grant select, insert, delete on public.course_document_pdf_assets to service_role;

create function public.course_document_pdf_asset_references(
  body jsonb, gate_enabled boolean, gate_after text
) returns table (job_id uuid, asset text, block_ids text[], is_public boolean)
language sql immutable security invoker set search_path = '' as $$
  with recursive blocks as (
    select value, ordinality as position
    from jsonb_array_elements(body) with ordinality
  ), gate as (
    -- The gate block itself is visible. An absent boundary leaves the whole document public.
    select min(position) as position from blocks where gate_enabled and value->>'id' = gate_after
  ), rich_nodes(block_id, position, node) as (
    select value->>'id', position, value->'content' from blocks where value->>'type' = 'rich_text'
    union all
    select parent.block_id, parent.position, child.value
    from rich_nodes parent
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(parent.node->'content') = 'array' then parent.node->'content' else '[]'::jsonb end
    ) child
  ), images as (
    select value->>'id' as block_id, position, value->>'url' as url from blocks where value->>'type' = 'image'
    union all
    select block_id, position, node#>>'{attrs,src}' from rich_nodes where node->>'type' = 'image'
  ), occurrences as (
    select distinct parts[1]::uuid as job_id, parts[2] as asset, images.position, images.block_id
    from images
    cross join lateral regexp_matches(
      btrim(images.url),
      '^[Hh][Tt][Tt][Pp][Ss]?://[^/?#\\[:space:]]+/api/course-document-pdfs/assets/([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})/(p[0-9]+-[0-9]+\.png)(?:[?#].*)?$'
    ) as matched(parts)
  )
  select occurrence.job_id, occurrence.asset, array_agg(occurrence.block_id order by occurrence.position),
         bool_or(gate.position is null or occurrence.position <= gate.position)
  from occurrences occurrence cross join gate
  group by occurrence.job_id, occurrence.asset;
$$;

create function public.sync_course_document_pdf_assets() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  delete from public.course_document_pdf_assets where document_id = new.id;
  if new.status = 'published' and new.deleted_at is null then
    insert into public.course_document_pdf_assets (document_id, job_id, asset, block_ids, is_public)
    select new.id, refs.* from public.course_document_pdf_asset_references(
      new.content, new.lead_gate_enabled, new.lead_gate_after_block_id
    ) refs;
  end if;
  return null;
end;
$$;
revoke all on function public.course_document_pdf_asset_references(jsonb, boolean, text) from public, anon, authenticated;
revoke all on function public.sync_course_document_pdf_assets() from public, anon, authenticated;
grant execute on function public.course_document_pdf_asset_references(jsonb, boolean, text) to service_role;

create trigger course_document_pdf_assets_sync
after insert or update of content, status, deleted_at, lead_gate_enabled, lead_gate_after_block_id
on public.course_documents for each row execute function public.sync_course_document_pdf_assets();

-- Install the trigger before backfilling so edits cannot race the initial publication index.
insert into public.course_document_pdf_assets (document_id, job_id, asset, block_ids, is_public)
select doc.id, refs.*
from public.course_documents doc
cross join lateral public.course_document_pdf_asset_references(
  doc.content, doc.lead_gate_enabled, doc.lead_gate_after_block_id
) refs
where doc.status = 'published' and doc.deleted_at is null;

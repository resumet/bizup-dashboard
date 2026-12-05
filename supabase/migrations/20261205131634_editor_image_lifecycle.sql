-- Keep the reference change in the same transaction as the editor save. Storage bytes
-- are removed through the Storage API only after the last committed reference goes away.
create schema if not exists editor_images_internal;
revoke all on schema editor_images_internal from public, anon, authenticated;

create table public.editor_image_files (
  bucket_id text not null check (bucket_id in ('course-document-images','guide-page-images')),
  object_path text not null,
  asset_key text generated always as (bucket_id || '/' || case when bucket_id = 'guide-page-images'
    then split_part(object_path,'/',2) || '/' || split_part(object_path,'/',3) else object_path end) stored primary key,
  cleanup_at timestamptz,
  deleting boolean not null default false
);
create index editor_image_files_due on public.editor_image_files(cleanup_at) where cleanup_at is not null;

create table editor_images_internal.refs (
  source_table text not null, source_id uuid not null, asset_key text not null,
  primary key(source_table,source_id,asset_key)
);
create index editor_image_refs_by_file on editor_images_internal.refs(asset_key);
alter table public.editor_image_files enable row level security;
revoke all on public.editor_image_files from public, anon, authenticated;
grant select, insert, update on public.editor_image_files to service_role;

-- Existing deployments used these public origins. Each upload also registers its
-- actual origin (including local development/custom domains), never a pasted URL.
create table editor_images_internal.origins (bucket_id text, origin text, primary key(bucket_id,origin));
grant usage on schema editor_images_internal to service_role;
grant select on editor_images_internal.refs to service_role;
grant select, insert on editor_images_internal.origins to service_role;
insert into editor_images_internal.origins values
 ('course-document-images',coalesce(nullif(current_setting('editor_images.storage_origin',true),''),'https://ymezcbzdxhjepbkzooni.supabase.co')),
 ('guide-page-images',coalesce(nullif(current_setting('editor_images.guide_origin',true),''),'https://bizup-dashboard.vercel.app'));

create function editor_images_internal.keys_in(body jsonb) returns table(asset_key text)
language sql stable strict set search_path = '' as $$
  select distinct coalesce('course-document-images/' || parts[2],
    'guide-page-images/' || parts[3] || '/' || parts[4] || '.webp')
  from jsonb_path_query(body,'strict $.** ? (@.type() == "string")') as leaf
  cross join lateral regexp_matches(leaf #>> '{}',
    '^(https?://[^/?#]+)?/(?:storage/v1/(?:object|render/image)/(?:public|sign)/course-document-images/([a-zA-Z0-9_./-]+)|api/guide-pages/([0-9a-f-]{36})/images/([0-9a-f-]{36}))(?:[?#].*)?$') parts
  where parts[1] is null or exists (select 1 from editor_images_internal.origins o
    where o.bucket_id = case when parts[2] is null then 'guide-page-images' else 'course-document-images' end
      and o.origin = lower(parts[1]));
$$;

create function editor_images_internal.sync_refs() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  doc jsonb;
  owner_id uuid;
  new_keys text[] := '{}';
  change record;
  claimed boolean;
begin
  if tg_op = 'DELETE' then
    owner_id := (to_jsonb(old)->>tg_argv[0])::uuid;
  else
    doc := to_jsonb(new);
    owner_id := (doc->>tg_argv[0])::uuid;
    select array(select asset_key from editor_images_internal.keys_in(
      jsonb_build_array(doc->tg_argv[1], doc->tg_argv[2]))) into new_keys;
  end if;
  -- Serialize appends, removals and claims on the same image, including across documents.
  for change in
    with previous as (select asset_key from editor_images_internal.refs
          where source_table = tg_table_name and source_id = owner_id),
         current_keys as (select unnest(new_keys) as asset_key)
    select coalesce(p.asset_key,n.asset_key) as key, n.asset_key is not null as adding
      from previous p full join current_keys n using(asset_key)
      where p.asset_key is null or n.asset_key is null order by 1
  loop
    select f.deleting into claimed from public.editor_image_files f where f.asset_key = change.key for update;
    if change.adding then
      if not found then
        -- A still-running older deployment may have uploaded between backfill
        -- and rollout. Only adopt actual objects from the two editor buckets.
        insert into public.editor_image_files(bucket_id,object_path)
          select o.bucket_id,o.name from storage.objects o
          where (o.bucket_id = 'course-document-images' and o.name = substr(change.key,length(o.bucket_id)+2)
                 and change.key like 'course-document-images/%')
             or (o.bucket_id = 'guide-page-images' and change.key = o.bucket_id || '/' ||
                     split_part(o.name,'/',2) || '/' || split_part(o.name,'/',3))
          on conflict do nothing;
        select f.deleting into claimed from public.editor_image_files f where f.asset_key = change.key for update;
        if not found then continue; end if;
      end if;
      if claimed then
        raise exception '이미 삭제된 첨부 이미지입니다. 파일을 다시 첨부해 주세요.' using errcode = 'PT409';
      end if;
      insert into editor_images_internal.refs values(tg_table_name,owner_id,change.key);
      update public.editor_image_files set cleanup_at = null where asset_key = change.key and cleanup_at is not null;
    else
      delete from editor_images_internal.refs where source_table = tg_table_name and source_id = owner_id and asset_key = change.key;
      update public.editor_image_files f set cleanup_at = now()
        where f.asset_key = change.key and not f.deleting
        and not exists (select 1 from editor_images_internal.refs r where r.asset_key = change.key);
    end if;
  end loop;
  return null;
end; $$;

-- Read the Storage catalogue, including legacy uploads, without marking unrelated
-- pre-existing files for deletion.
lock table public.workspace_guide_pages, public.course_documents, public.instructor_contract_templates,
  public.instructor_contracts, public.course_post_sales_pages, public.course_replay_guides,
  public.course_replay_guide_templates in share row exclusive mode;
insert into public.editor_image_files(bucket_id,object_path)
select bucket_id,name from storage.objects
where bucket_id = 'course-document-images'
   or (bucket_id = 'guide-page-images' and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.webp$')
on conflict do nothing;

do $$
declare s record; body text; cols text;
begin
  for s in select * from (values
    ('workspace_guide_pages','id','content',null),
    ('course_documents','id','content',null),
    ('instructor_contract_templates','id','template',null),
    ('instructor_contracts','id','rendered_content',null),
    ('course_post_sales_pages','course_id','draft','published'),
    ('course_replay_guides','course_id','draft','published'),
    ('course_replay_guide_templates','id','draft',null)
  ) as sources(tbl,id_col,first_col,second_col) loop
    cols := format('%I',s.first_col);
    if s.second_col is not null then cols := cols || format(', %I',s.second_col); end if;
    body := 'jsonb_build_array(' || cols || ')';
    execute format('insert into editor_images_internal.refs select %L,%I,k.asset_key from public.%I
      cross join lateral editor_images_internal.keys_in(%s) k
      join public.editor_image_files f using(asset_key)',s.tbl,s.id_col,s.tbl,body);
    execute format('create trigger sync_editor_image_refs after insert or update of %s or delete on public.%I
      for each row execute function editor_images_internal.sync_refs(%L,%L,%L)',
      cols,s.tbl,s.id_col,s.first_col,coalesce(s.second_col,''));
  end loop;
end; $$;

create function public.register_editor_image_upload(p_bucket text,p_path text,p_origin text) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  insert into editor_images_internal.origins values (p_bucket,lower(p_origin)) on conflict do nothing;
  insert into public.editor_image_files(bucket_id,object_path,cleanup_at)
    values (p_bucket,p_path,now()+interval '7 days');
end; $$;
revoke all on function public.register_editor_image_upload(text,text,text) from public,anon,authenticated;
grant execute on function public.register_editor_image_upload(text,text,text) to service_role;

-- Once claimed, block stale writes that would restore the old URL while an HTTP
-- removal is in flight. Keep the tombstone after successful (or repeated) removal.
create function public.claim_editor_image_cleanup(p_limit integer)
returns table(asset_key text,bucket_id text,object_path text)
language sql security invoker set search_path = '' as $$
  with due as (
    select f.asset_key from public.editor_image_files f
    where f.cleanup_at <= now() and not exists (
      select 1 from editor_images_internal.refs r where r.asset_key = f.asset_key)
    order by f.cleanup_at, f.asset_key limit least(greatest(p_limit,1),100) for update of f skip locked
  )
  update public.editor_image_files f set deleting = true, cleanup_at = now() + interval '5 minutes'
    from due where f.asset_key = due.asset_key returning f.asset_key,f.bucket_id,f.object_path;
$$;
revoke all on function public.claim_editor_image_cleanup(integer) from public, anon, authenticated;
grant execute on function public.claim_editor_image_cleanup(integer) to service_role;
revoke all on all functions in schema editor_images_internal from public, anon, authenticated;
notify pgrst, 'reload schema';

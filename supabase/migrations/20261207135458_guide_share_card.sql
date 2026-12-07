alter table public.workspace_guide_pages
  add column share_title text not null default '' check (length(share_title) <= 200),
  add column share_description text not null default '' check (length(share_description) <= 500),
  add column share_image_path text check (
    share_image_path is null or share_image_path ~
      ('^/api/guide-pages/' || id::text || '/images/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
  );

drop trigger sync_editor_image_refs on public.workspace_guide_pages;
create trigger sync_editor_image_refs
  after insert or update of content, share_image_path or delete on public.workspace_guide_pages
  for each row execute function editor_images_internal.sync_refs('id','content','share_image_path');

notify pgrst, 'reload schema';

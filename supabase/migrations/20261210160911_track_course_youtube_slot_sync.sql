alter table public.courses
  add column free_chat_youtube_sync_pending boolean not null default false;

-- Sync previously saved live URLs the next time their course is saved.
update public.courses
set free_chat_youtube_sync_pending = true
where course_viewing_link <> '';

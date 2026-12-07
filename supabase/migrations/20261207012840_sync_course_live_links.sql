-- Keep both existing write paths (including older app versions) compatible.
create function public.sync_course_live_links() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.course_viewing_link := coalesce(nullif(new.course_viewing_link, ''), new.webinar_youtube_live_url, '');
  elsif new.course_viewing_link is not distinct from old.course_viewing_link then
    new.course_viewing_link := new.webinar_youtube_live_url;
  end if;
  new.webinar_youtube_live_url := new.course_viewing_link;
  return new;
end;
$$;

create trigger sync_course_live_links before insert or update of course_viewing_link, webinar_youtube_live_url
on public.courses for each row execute function public.sync_course_live_links();

with existing as (
  select c.id, coalesce(nullif(c.course_viewing_link, ''), nullif(c.webinar_youtube_live_url, ''),
    nullif(p.published->>'replayUrl', ''), nullif(p.draft->>'replayUrl', ''), '') as link
  from public.courses c left join public.course_post_sales_pages p on p.course_id = c.id
)
update public.courses c set course_viewing_link = e.link, webinar_youtube_live_url = e.link
from existing e where c.id = e.id and (c.course_viewing_link <> e.link or c.webinar_youtube_live_url <> e.link);

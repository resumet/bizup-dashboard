alter table public.courses
  add column replay_guide_link text not null default '',
  add column replay_guide_short_link text not null default '';

alter table public.course_replay_guides
  add column public_origin text not null default 'https://bizup-dashboard.vercel.app';

update public.courses c
set replay_guide_link = case when g.has_publication then g.public_origin || '/public/replay-guide/' || g.token::text else '' end,
    replay_guide_short_link = coalesce(g.short_url, '')
from public.course_replay_guides g
where c.id = g.course_id and (g.has_publication or g.short_url is not null);

create function public.sync_replay_guide_course_link()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  original text := case when new.published is not null then new.public_origin || '/public/replay-guide/' || new.token::text else '' end;
begin
  update public.courses set replay_guide_link = original, updated_at = now()
    where id = new.course_id and replay_guide_link is distinct from original;
  return new;
end;
$$;
revoke all on function public.sync_replay_guide_course_link() from public, anon, authenticated;
create trigger sync_course_replay_link after insert or update of published, token, public_origin on public.course_replay_guides
  for each row execute function public.sync_replay_guide_course_link();

create function public.protect_course_original_links()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      if new.free_gift_link <> '' or new.replay_guide_link <> '' then raise exception 'READ_ONLY_LINK'; end if;
    elsif new.free_gift_link is distinct from old.free_gift_link or new.replay_guide_link is distinct from old.replay_guide_link then
      raise exception 'READ_ONLY_LINK';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.protect_course_original_links() from public, anon, authenticated;
create trigger protect_course_original_links before insert or update of free_gift_link, replay_guide_link on public.courses
  for each row execute function public.protect_course_original_links();

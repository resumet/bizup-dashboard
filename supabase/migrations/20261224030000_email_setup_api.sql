-- Preserve historical sends and content. Never silently move an approved custom send.
update public.email_campaigns set enabled=false
where step in ('12','10') or (step='0' and (days is distinct from 0 or at_time is distinct from time '10:00'));
update public.email_templates set draft_schedule=null
where draft_schedule->>'step' in ('12','10');
update public.email_templates set draft_schedule='{"step":"0","days":0,"time":"10:00:00"}', tested=null
where draft_schedule->>'step'='0' and draft_schedule <> '{"step":"0","days":0,"time":"10:00:00"}'::jsonb;

create table public.email_setup_keys (
  course_id uuid primary key references public.courses(id) on delete cascade,
  key_hash text unique not null check (length(key_hash)=64),
  issued_by uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null
);
alter table public.email_setup_keys enable row level security;
revoke all on public.email_setup_keys from public, anon, authenticated;
grant select, insert, update, delete on public.email_setup_keys to service_role;

-- Lock the credential for the whole batch so concurrent edits or rotation cannot partially apply.
create function public.save_email_setup(p_hash text, p_course uuid, p_drafts jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare item jsonb; current_id uuid; current_version timestamptz;
begin
  perform 1 from public.email_setup_keys where course_id=p_course and key_hash=p_hash
    and expires_at>now() for update;
  if not found then raise exception 'invalid key' using errcode='28000'; end if;
  for item in select value from jsonb_array_elements(p_drafts) loop
    select id,updated_at into current_id,current_version from public.email_templates
    where course_id=p_course and draft_schedule->>'step'=item->'schedule'->>'step'
    order by updated_at desc,id limit 1 for update;
    if (item->>'version')::timestamptz is distinct from current_version then
      raise exception 'draft conflict' using errcode='40001';
    end if;
    if current_id is null then
      insert into public.email_templates(course_id,content,draft_schedule)
      values(p_course,item->'content',item->'schedule');
    else
      update public.email_templates set content=item->'content',draft_schedule=item->'schedule',
        updated_at=clock_timestamp(),tested=null where id=current_id and course_id=p_course;
    end if;
  end loop;
end $$;
revoke all on function public.save_email_setup(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.save_email_setup(text,uuid,jsonb) to service_role;

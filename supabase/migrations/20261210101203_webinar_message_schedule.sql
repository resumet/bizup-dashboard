create table public.webinar_message_sessions (
  course_id uuid not null references public.courses(id) on delete cascade,
  session_key text not null check (session_key in ('webinar','encore1','encore2')),
  starts_at timestamptz, ends_at timestamptz, live_link text not null default '',
  revision integer not null default 1,
  primary key (course_id, session_key),
  check (ends_at is null or starts_at is null or ends_at >= starts_at)
);
create table public.webinar_message_drafts (
  course_id uuid not null references public.courses(id) on delete cascade,
  slot text not null, channel text not null check (channel in ('text','talk')),
  template_id text not null references public.message_templates(id),
  variables jsonb not null default '{}', revision integer not null default 1,
  primary key (course_id, slot, channel)
);
alter table public.webinar_message_sessions enable row level security;
alter table public.webinar_message_drafts enable row level security;
revoke all on public.webinar_message_sessions, public.webinar_message_drafts from public, anon, authenticated;
grant select, insert, update on public.webinar_message_sessions, public.webinar_message_drafts to service_role;

alter table public.address_book_message_jobs
  add column webinar_course_id uuid,
  add column webinar_slot text,
  add column webinar_channel text,
  add column webinar_start_unconfirmed boolean not null default false,
  add foreign key (webinar_course_id,workspace_id) references public.courses(id,workspace_id) on delete cascade,
  drop constraint address_message_source_check,
  add constraint address_message_source_check check (
    (webinar_course_id is null and webinar_slot is null and webinar_channel is null and
      ((address_book_id is not null and course_job_id is null and course_job_version is null)
      or (address_book_id is null and course_job_id is not null and course_job_version is not null)))
    or (webinar_course_id is not null and webinar_slot is not null and webinar_channel is not null
      and webinar_channel in ('talk','text') and address_book_id is null and course_job_id is null and course_job_version is null)
  );
create unique index webinar_message_single_dispatch on public.address_book_message_jobs(webinar_course_id,webinar_slot,webinar_channel)
  where webinar_course_id is not null;

create table public.webinar_message_queue (
  job_id uuid primary key references public.address_book_message_jobs(id) on delete cascade,
  contacts jsonb not null
);
alter table public.webinar_message_queue enable row level security;
revoke all on public.webinar_message_queue from public, anon, authenticated;
grant select, insert, delete on public.webinar_message_queue to service_role;

create function public.reserve_webinar_message(p_course uuid, p_slot text, p_channel text, p_actor uuid,
  p_draft_revision int, p_session_revision int, p_roster_version timestamptz, p_provider text, p_contacts jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
  d public.webinar_message_drafts;
  c public.courses;
  j uuid;
begin
  select * into strict c from public.courses where id=p_course for share;
  if not exists(select 1 from public.workspace_members where workspace_id=c.workspace_id and user_id=p_actor)
    then raise exception 'not a member'; end if;
  perform 1 from public.course_free_students where course_id=p_course and updated_at=p_roster_version for share;
  if not found then raise exception 'roster changed'; end if;
  select * into strict d from public.webinar_message_drafts where course_id=p_course and slot=p_slot
    and channel=p_channel and revision=p_draft_revision for share;
  if coalesce((select revision from public.webinar_message_sessions where course_id=p_course
    and session_key=split_part(p_slot,'.',1) for share),0) <> p_session_revision then raise exception 'schedule changed'; end if;
  insert into public.address_book_message_jobs(workspace_id,webinar_course_id,webinar_slot,webinar_channel,
    template_id,template_code,provider,course_name,target_scope,requested_by,requested_count,status)
    select c.workspace_id,c.id,p_slot,p_channel,t.id,t.template_code,p_provider,c.name,'all',p_actor,jsonb_array_length(p_contacts),'processing'
    from public.message_templates t where t.id=d.template_id and (t.workspace_id=c.workspace_id or (t.workspace_id is null and t.is_system))
    returning id into strict j;
  insert into public.webinar_message_queue values(j,p_contacts);
  return j;
end;
$$;
revoke all on function public.reserve_webinar_message(uuid,text,text,uuid,int,int,timestamptz,text,jsonb) from public,anon,authenticated;
grant execute on function public.reserve_webinar_message(uuid,text,text,uuid,int,int,timestamptz,text,jsonb) to service_role;

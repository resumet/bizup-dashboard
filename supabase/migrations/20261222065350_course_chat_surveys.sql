create table public.course_chat_surveys (
  course_id uuid primary key references public.courses(id) on delete cascade,
  token uuid not null unique,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  accepting boolean not null,
  revision integer not null default 1,
  previous_form text,
  previous_sheet text
);
create table public.course_chat_answers (
  survey_token uuid not null references public.course_chat_surveys(token) on delete cascade,
  submission_id uuid not null,
  submitted_at timestamptz not null default now(),
  answers jsonb not null check (answers->'consent' is not distinct from 'true'::jsonb),
  primary key (survey_token, submission_id)
);
create index course_chat_answers_by_time on public.course_chat_answers(survey_token, submitted_at desc, submission_id);
alter table public.course_chat_surveys enable row level security;
alter table public.course_chat_answers enable row level security;
revoke all on public.course_chat_surveys, public.course_chat_answers from public, anon, authenticated;
grant select, insert, update on public.course_chat_surveys to service_role;
grant select, insert, delete on public.course_chat_answers to service_role;

create function public.save_course_chat_survey(p_course uuid, p_workspace uuid, p_original jsonb,
  p_draft jsonb, p_token uuid, p_title text, p_accepting boolean, p_revision integer)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.courses where id=p_course and workspace_id=p_workspace for update;
  if not found or not exists (
    select 1 from (select 1) dummy left join public.course_chat_surveys s on s.course_id=p_course
    where coalesce(s.revision,0)=p_revision and (s.token is null or s.token=p_token)
  ) then return false; end if;
  if not public.save_course_chat_room_info(p_course,p_workspace,p_original,p_draft) then return false; end if;
  insert into public.course_chat_surveys as s(course_id,token,title,accepting,previous_form,previous_sheet)
    values(p_course,p_token,p_title,p_accepting,p_original->>'questionFormUrl',p_original->>'responseSheetUrl')
    on conflict(course_id) do update set title=excluded.title, accepting=excluded.accepting, revision=s.revision+1;
  return true;
end;
$$;
create function public.submit_course_chat_answer(p_token uuid, p_submission uuid, p_answers jsonb)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.course_chat_surveys s join public.courses c on c.id=s.course_id
    where s.token=p_token and s.accepting and right(c.pre_question_form_link,44)='/survey/' || p_token::text
    for share of s,c;
  if not found then return false; end if;
  insert into public.course_chat_answers(survey_token,submission_id,answers)
    values(p_token,p_submission,p_answers) on conflict do nothing;
  return true;
end;
$$;
revoke all on function public.save_course_chat_survey(uuid,uuid,jsonb,jsonb,uuid,text,boolean,integer),
  public.submit_course_chat_answer(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.save_course_chat_survey(uuid,uuid,jsonb,jsonb,uuid,text,boolean,integer),
  public.submit_course_chat_answer(uuid,uuid,jsonb) to service_role;
do $$
begin
  if to_regprocedure('cron.schedule(text,text,text)') is not null then
    perform cron.schedule('bizup-expire-course-chat-answers','10 18 * * *',
      $job$delete from public.course_chat_answers where submitted_at <= now() - interval '1 year'$job$);
  end if;
end $$;
notify pgrst,'reload schema';

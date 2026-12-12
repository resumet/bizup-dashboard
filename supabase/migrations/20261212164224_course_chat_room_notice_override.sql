alter table public.courses
  add column chat_room_notice_override text
  check (char_length(chat_room_notice_override) <= 20000 and chat_room_notice_override ~ '[^[:space:]]');

create or replace function public.save_course_chat_room_info(
  p_course uuid, p_workspace uuid, p_original jsonb, p_draft jsonb
)
returns boolean
language sql volatile security invoker set search_path = ''
as $$
  with saved as (
    update public.courses as c
    set pre_question_form_link = p_draft->>'questionFormUrl',
        pre_question_responses_link = p_draft->>'responseSheetUrl',
        chat_room_highlights = p_draft->>'highlights',
        pre_question_form_introduction = case when p_draft ? 'formIntroduction'
          then p_draft->>'formIntroduction' else c.pre_question_form_introduction end,
        chat_room_notice_override = case when p_draft ? 'noticeOverride'
          then p_draft->>'noticeOverride' else c.chat_room_notice_override end,
        updated_at = now()
    where c.id = p_course and c.workspace_id = p_workspace
      and coalesce(c.pre_question_form_link, '') = p_original->>'questionFormUrl'
      and coalesce(c.pre_question_responses_link, '') = p_original->>'responseSheetUrl'
      and c.chat_room_highlights = p_original->>'highlights'
      and (p_draft ? 'formIntroduction') = (p_original ? 'formIntroduction')
      and (not (p_original ? 'formIntroduction')
        or c.pre_question_form_introduction is not distinct from p_original->>'formIntroduction')
      and (p_draft ? 'noticeOverride') = (p_original ? 'noticeOverride')
      and (not (p_original ? 'noticeOverride')
        or c.chat_room_notice_override is not distinct from p_original->>'noticeOverride')
    returning c.id
  )
  select exists(select 1 from saved);
$$;

notify pgrst, 'reload schema';

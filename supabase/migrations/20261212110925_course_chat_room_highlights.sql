alter table public.courses
  add column chat_room_highlights text not null default ''
  check (char_length(chat_room_highlights) <= 4000);

create function public.save_course_chat_room_info(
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
        updated_at = now()
    where c.id = p_course and c.workspace_id = p_workspace
      and coalesce(c.pre_question_form_link, '') = p_original->>'questionFormUrl'
      and coalesce(c.pre_question_responses_link, '') = p_original->>'responseSheetUrl'
      and c.chat_room_highlights = p_original->>'highlights'
    returning c.id
  )
  select exists(select 1 from saved);
$$;

revoke all on function public.save_course_chat_room_info(uuid,uuid,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.save_course_chat_room_info(uuid,uuid,jsonb,jsonb) to service_role;

notify pgrst, 'reload schema';

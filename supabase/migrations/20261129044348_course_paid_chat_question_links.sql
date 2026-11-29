alter table public.courses
  add column paid_chat_question_form_link text not null default '',
  add column paid_chat_question_responses_link text not null default '';

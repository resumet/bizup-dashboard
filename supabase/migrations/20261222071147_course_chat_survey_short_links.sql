alter table public.course_chat_surveys
  add column form_short_url text check (form_short_url ~ '^https://bizup[.]im/[a-zA-Z0-9]+$'),
  add column answers_short_url text check (answers_short_url ~ '^https://bizup[.]im/[a-zA-Z0-9]+$'),
  add constraint course_chat_survey_distinct_links check (form_short_url <> answers_short_url);

notify pgrst, 'reload schema';

alter table public.webinar_message_drafts
  add column text_body text,
  alter column template_id drop not null,
  add constraint webinar_message_drafts_content_check check (
    (template_id is not null and text_body is null)
    or (channel = 'text' and template_id is null and text_body is not null)
  );

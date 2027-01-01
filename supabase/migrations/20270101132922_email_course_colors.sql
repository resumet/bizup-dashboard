alter table public.email_settings
  add column highlight_color text not null default '#ffd09a'
    check (highlight_color ~ '^#[0-9a-fA-F]{6}$'),
  add column button_color text not null default '#d6f25b'
    check (button_color ~ '^#[0-9a-fA-F]{6}$');

notify pgrst, 'reload schema';

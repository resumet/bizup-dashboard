alter table public.workspace_notes
  add column course_id uuid,
  add constraint workspace_notes_course_fk foreign key (course_id, workspace_id)
    references public.courses (id, workspace_id) on delete set null (course_id);

create index workspace_notes_course_idx on public.workspace_notes (course_id, workspace_id)
  where course_id is not null;

create view public.workspace_note_course_history with (security_invoker = true) as
select id, course_id, workspace_id, author_name, created_at, updated_at,
  (select jsonb_agg(block - 'src' order by pos)
   from jsonb_array_elements(blocks) with ordinality as b(block, pos)) as blocks
from public.workspace_notes where course_id is not null;
revoke all on public.workspace_note_course_history from public, anon, authenticated;
grant select on public.workspace_note_course_history to service_role;

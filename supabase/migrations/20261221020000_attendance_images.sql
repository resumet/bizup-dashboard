create trigger sync_editor_image_refs after insert or update of design or delete
  on public.course_attendance_books for each row
  execute function editor_images_internal.sync_refs('id','design','');

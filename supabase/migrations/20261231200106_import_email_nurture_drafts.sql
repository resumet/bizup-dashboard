-- Replace the latest draft per step atomically, preserving active campaign snapshots.
create function public.import_email_nurture_drafts(p_course uuid, p_drafts jsonb)
returns setof public.email_templates language plpgsql security invoker set search_path='' as $$
declare item jsonb; current_row public.email_templates;
begin
  perform 1 from public.courses where id=p_course for update;
  if not found then raise exception 'course not found'; end if;
  for item in select value from jsonb_array_elements(p_drafts) loop
    select * into current_row from public.email_templates
    where course_id=p_course and draft_schedule->>'step'=item->'schedule'->>'step'
    order by updated_at desc,id limit 1 for update;
    if (item->>'version')::timestamptz is distinct from current_row.updated_at then
      raise exception 'draft conflict' using errcode='40001';
    end if;
    if current_row.id is null then
      insert into public.email_templates(course_id,content,draft_schedule)
      values(p_course,item->'content',item->'schedule') returning * into current_row;
    else
      update public.email_templates set content=item->'content',draft_schedule=item->'schedule',
        updated_at=clock_timestamp(),tested=null where id=current_row.id and course_id=p_course returning * into current_row;
    end if;
    return next current_row;
  end loop;
end $$;
revoke all on function public.import_email_nurture_drafts(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.import_email_nurture_drafts(uuid,jsonb) to service_role;

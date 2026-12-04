alter table public.courses
  add column paid_course_sessions jsonb not null default '[]' check (jsonb_typeof(paid_course_sessions) = 'array'),
  add column paid_course_gifts jsonb not null default '[]' check (jsonb_typeof(paid_course_gifts) = 'array'),
  add column course_info_revision integer not null default 0;

create function public.save_course_information(
  p_workspace uuid, p_course uuid, p_revision integer, p_section text, p_rows jsonb
) returns integer language plpgsql security invoker set search_path = '' as $$
declare
  next_revision integer;
begin
  if p_section not in ('sessions','gifts','options') or jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'Invalid course information';
  end if;
  update public.courses set
    paid_course_sessions = case when p_section = 'sessions' then p_rows else paid_course_sessions end,
    paid_course_gifts = case when p_section = 'gifts' then p_rows else paid_course_gifts end,
    course_info_revision = course_info_revision + 1
  where id = p_course and workspace_id = p_workspace and course_info_revision = p_revision
  returning course_info_revision into next_revision;
  if not found then return null; end if;

  if p_section = 'options' then
    delete from public.course_options o where o.course_id = p_course and not exists (
      select 1 from jsonb_array_elements(p_rows) r where (r->>'id')::uuid = o.id
    );
    insert into public.course_options as o (id,course_id,name,list_price,sale_price,group_chat_link,entry_code,sort_order)
    select (r->>'id')::uuid, p_course, r->>'name', (r->>'listPrice')::bigint, (r->>'salePrice')::bigint,
           r->>'groupChatLink', r->>'entryCode', position - 1
    from jsonb_array_elements(p_rows) with ordinality as items(r,position)
    on conflict (id) do update set
      name = excluded.name, list_price = excluded.list_price, sale_price = excluded.sale_price,
      group_chat_link = excluded.group_chat_link, entry_code = excluded.entry_code, sort_order = excluded.sort_order
    where o.course_id = excluded.course_id;
    if (select count(*) from public.course_options where course_id = p_course) <> jsonb_array_length(p_rows) then
      raise exception 'Invalid option identifiers';
    end if;
  end if;
  return next_revision;
end;
$$;
revoke all on function public.save_course_information(uuid,uuid,integer,text,jsonb) from public, anon, authenticated;
grant execute on function public.save_course_information(uuid,uuid,integer,text,jsonb) to service_role;

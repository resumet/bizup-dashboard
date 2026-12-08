alter table public.workspace_guide_pages
  add column editor_mode text not null default 'rich',
  add column html_source text,
  add column created_by uuid,
  add column created_by_name text,
  add column updated_by uuid,
  add column updated_by_name text,
  drop constraint workspace_guide_pages_content_check,
  add constraint workspace_guide_pages_body_check check (
    case editor_mode
      when 'rich' then html_source is null and case when jsonb_typeof(content) = 'array'
        then jsonb_array_length(content) between 1 and 500 else false end
      when 'html' then content = '[]'::jsonb and html_source is not null
        and length(btrim(html_source)) > 0 and length(html_source) <= 1000000
      else false end
  );

create function public.keep_guide_creation_fields() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.editor_mode, new.created_by, new.created_by_name) is distinct from
     (old.editor_mode, old.created_by, old.created_by_name) then
    raise exception '안내 문서의 작성 모드와 최초 작성자는 변경할 수 없습니다.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.keep_guide_creation_fields() from public, anon, authenticated;
create trigger keep_guide_creation_fields before update of editor_mode, created_by, created_by_name
  on public.workspace_guide_pages for each row execute function public.keep_guide_creation_fields();

grant delete on public.workspace_guide_pages to service_role;
notify pgrst, 'reload schema';

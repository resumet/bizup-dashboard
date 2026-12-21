alter table public.course_attendance_books
  add column design jsonb,
  alter column code drop not null;

alter table public.course_attendance_entries
  drop constraint course_attendance_entries_pkey,
  add column entry_id uuid default gen_random_uuid() primary key,
  add column consent_at timestamptz,
  alter column email drop not null,
  alter column kakao_id drop not null,
  add constraint attendance_identity check (kakao_id is not null or
    (phone ~ '^010-[0-9]{4}-[0-9]{4}$' and consent_at is not null));

create unique index attendance_legacy_account on public.course_attendance_entries(book_id,kakao_id);
create unique index attendance_form_phone on public.course_attendance_entries(book_id,phone) where kakao_id is null;

drop function public.record_course_attendance(uuid,text,text,text,text,text);

create function public.check_in_course(p_book_id uuid, p_name text, p_phone text, p_consent boolean)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  course_name_value text;
  completion jsonb;
begin
  if p_consent is not true or nullif(btrim(p_name),'') is null or length(p_name)>80
     or p_phone is null or p_phone !~ '^010-[0-9]{4}-[0-9]{4}$' then
    return jsonb_build_object('result','invalid');
  end if;
  select c.name, b.design->'complete' into course_name_value, completion
    from public.course_attendance_books b join public.courses c on c.id=b.course_id
    where b.id=p_book_id and b.published for share of b;
  if not found then return jsonb_build_object('result','closed'); end if;

  insert into public.course_attendance_entries(book_id,name,phone,course_name,consent_at)
    select p_book_id,btrim(p_name),p_phone,course_name_value,now()
    where not exists (
      select 1 from public.course_attendance_entries
      where book_id=p_book_id and kakao_id is not null
        and regexp_replace(regexp_replace(phone,'[^0-9]','','g'),'^8210','010')=replace(p_phone,'-','')
    ) on conflict do nothing;
  return jsonb_build_object('result','recorded','complete',completion);
end;
$$;
revoke all on function public.check_in_course(uuid,text,text,boolean) from public,anon,authenticated;
grant execute on function public.check_in_course(uuid,text,text,boolean) to service_role;

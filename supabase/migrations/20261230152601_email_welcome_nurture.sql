-- No campaign is inserted or activated. Existing rows keep their original schedule.
alter table public.email_campaigns add column if not exists delay_minutes smallint,
  add constraint email_welcome_schedule check (
    case when step='welcome_nurture' then
      delay_minutes is not null and delay_minutes between 0 and 1440
      and days is null and at_time is null and due is null
    else delay_minutes is null end
  );

-- Consent may be recorded after a roster sync, without changing search_revision.
create function public.email_refresh_welcome_consent() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  update public.email_campaigns set revision=null, processed=null
  where course_id in (select course_id from changed_consents) and step='welcome_nurture' and enabled;
  return null;
end $$;
revoke all on function public.email_refresh_welcome_consent() from public,anon,authenticated;
create trigger email_refresh_welcome_consent after insert on public.email_consents
referencing new table as changed_consents for each statement execute function public.email_refresh_welcome_consent();

-- A new approval starts a new admission window. Don't send a new approved message to an old queue.
create function public.email_close_welcome_window() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  update public.email_jobs set status='failed',error='웰컴 단계 중지 또는 재승인으로 예약 취소'
    where campaign_id=old.id and status='queued';
  return null;
end $$;
revoke all on function public.email_close_welcome_window() from public,anon,authenticated;
create trigger email_close_welcome_window after update of enabled,activated on public.email_campaigns
for each row when (old.step='welcome_nurture' and (not new.enabled or new.activated<>old.activated))
execute function public.email_close_welcome_window();

-- One due step per transaction. The source revision invalidates any unsent snapshot.
create or replace function public.email_enqueue() returns uuid language plpgsql set search_path=public as $$
declare c record;
begin
 -- A revoked consent must not leave a pending job repeatedly claiming a delivery slot.
 update email_jobs j set status='failed',error='광고 이메일 수신 동의 미확인'
 from email_campaigns a where j.campaign_id=a.id and a.step='welcome_nurture' and j.status='queued'
 and not exists(select from email_consents e where e.course_id=j.course_id and e.email=j.email and e.granted_at<=now());
 -- Drop invalid pending work after a schedule change. Retain all attempted jobs.
 delete from email_jobs j using email_campaigns a,courses b
 where j.status='queued' and j.attempts=0 and a.id=j.campaign_id and b.id=a.course_id
 and (not a.enabled or b.free_webinar_at is null or b.free_webinar_at<=now()
 or (a.step='welcome_nurture' and j.due>=b.free_webinar_at)
 or (a.days is not null and j.due<>email_due(b.free_webinar_at,a.days,a.at_time)));
 select a.*, f.search_revision as rev, b.free_webinar_at as webinar,
 case when a.days is not null then email_due(b.free_webinar_at,a.days,a.at_time) else a.due end as target
 into c from email_campaigns a join courses b on b.id=a.course_id
 join course_free_students f on f.course_id=a.course_id join email_settings s on s.course_id=a.course_id
 where a.enabled and b.free_webinar_at>now() and
 (a.step like 'manual:%' or not s.paused) and
 ((a.step in ('welcome','welcome_nurture') and (a.processed is null or a.revision is distinct from f.search_revision))
 or (a.days is not null and email_due(b.free_webinar_at,a.days,a.at_time) between greatest(a.activated,now()-interval '30 minutes') and now()
 and a.processed is distinct from email_due(b.free_webinar_at,a.days,a.at_time))
 or (a.step like 'manual:%' and a.due<=now() and a.processed is null)
 or (a.processed is not null and a.revision is distinct from f.search_revision
 and exists(select from email_jobs j where j.campaign_id=a.id and j.status='queued')))
 order by a.processed nulls first,a.id limit 1 for update of a skip locked;
 if not found then return null; end if;
 -- A roster edit must not reset throttling, invalidate a long-running batch,
 -- or add late applicants to a previously approved audience.
 with roster as materialized (
 select lower(trim(r->>'email')) as address,r->>'username' as recipient_name,
 case when r->>'appliedAt' ~ '^\d{4}-\d\d-\d\d[T ]\d\d:\d\d' and pg_input_is_valid(r->>'appliedAt','timestamptz')
 then case when r->>'appliedAt' ~ '(Z|[+-]\d\d:?\d\d)$' then (r->>'appliedAt')::timestamptz
 else (r->>'appliedAt')::timestamp at time zone 'Asia/Seoul' end end applied,
 case when c.step='welcome_nurture' then coalesce(nullif(trim(r->>'customerId'),''),nullif(trim(r->>'applicantId'),''))
 else nullif(trim(coalesce(r->>'applicantId',r->>'customerId')),'') end as person
 from course_free_students f cross join lateral jsonb_array_elements(f.rows) r where f.course_id=c.course_id
 ), candidates as materialized (
 select *,count(*) over(partition by address) copies from roster
 ), eligible as materialized (
 select address,coalesce('id:'||person,'email:'||address) as identity_key,applied,recipient_name,
 case when c.step='welcome_nurture' then applied+make_interval(mins=>c.delay_minutes)
 else coalesce(c.target,applied) end as scheduled
 from candidates x where copies=1 and address ~ '^[^[:space:]@,;<>]+@[^[:space:]@,;<>]+\.[^[:space:]@,;<>]+$'
 and (c.recipient_filter is null or c.recipient_filter ? address)
 and not exists(select from email_suppressions where email=address)
 and ((c.step='welcome' and applied between c.activated and now())
 or (c.step='welcome_nurture' and applied between c.activated and now()
     and applied+make_interval(mins=>c.delay_minutes)<c.webinar
     and exists(select from email_consents where course_id=c.course_id and email=address and granted_at<=now()))
 or (c.step not in ('welcome','welcome_nurture') and applied<=c.target and exists(select from email_consents where course_id=c.course_id and email=address and granted_at<=c.target)))
 ), refreshed as (
 update email_jobs j set revision=c.rev,recipient_name=e.recipient_name,
 due=case when c.step='welcome_nurture' and j.attempts=0 then e.scheduled else j.due end
 from eligible e where j.campaign_id=c.id and j.status='queued'
 and j.revision is distinct from c.rev and j.email=e.address and j.applicant=e.identity_key
 )
 insert into email_jobs(course_id,campaign_id,email,applicant,due,revision,recipient_name,template_id,content_title)
 select c.course_id,c.id,address,identity_key,scheduled,c.rev,recipient_name,c.template_id,coalesce(c.content->>'subject','')
 from eligible where c.step in ('welcome','welcome_nurture') or c.processed is distinct from c.target
 on conflict do nothing;
 update email_jobs set status='failed',error='명단 변경으로 발송 대상에서 제외'
 where campaign_id=c.id and status='queued' and revision is distinct from c.rev;
 update email_campaigns set processed=coalesce(c.target,now()),revision=c.rev where id=c.id;
 return c.id;
end $$;

create or replace function public.email_begin(job uuid,claim uuid,urls jsonb,webinar timestamptz,approved timestamptz,subject_line text,body_copy text) returns boolean language plpgsql set search_path=public as $$
begin
 update email_jobs j set status='sending',started=now(),attempts=attempts+1,links=urls,error=null,
 template_id=a.template_id,content_title=coalesce(a.content->>'subject',''),sent_subject=subject_line,sent_body=body_copy
 from email_campaigns a join courses b on b.id=a.course_id join email_settings s on s.course_id=a.course_id
 join course_free_students f on f.course_id=a.course_id
 where j.id=job and j.status='queued' and j.lease=claim and j.leased_until>now() and a.id=j.campaign_id
 and j.due<=now() and a.activated=approved and a.enabled and b.free_webinar_at=webinar and webinar>now() and j.revision=f.search_revision
 and (a.step like 'manual:%' or not s.paused) and (a.days is null or j.due=email_due(webinar,a.days,a.at_time))
 and not exists(select from email_suppressions where email=j.email)
 and (a.step='welcome' or exists(select from email_consents where course_id=j.course_id and email=j.email and granted_at<=now()));
 return found;
end $$;

notify pgrst,'reload schema';

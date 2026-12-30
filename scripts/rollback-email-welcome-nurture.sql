-- Run only after rolling back application code and stopping welcome_nurture.
-- Preserve draft schedules, approved copies, jobs and analytics. No history is deleted.
begin;
lock table public.email_campaigns in share row exclusive mode;
do $$
begin
 if exists(select from public.email_campaigns c where c.step='welcome_nurture' and
   (c.enabled or exists(select from public.email_jobs j where j.campaign_id=c.id and j.status in ('queued','sending'))))
 then raise exception 'Disable welcome_nurture and drain pending jobs before rollback'; end if;
end $$;

drop trigger email_refresh_welcome_consent on public.email_consents;
drop function public.email_refresh_welcome_consent();
drop trigger email_close_welcome_window on public.email_campaigns;
drop function public.email_close_welcome_window();

create or replace function public.email_enqueue() returns uuid language plpgsql set search_path=public as $$
declare c record;
begin
 -- Drop invalid pending work after a schedule change. Retain all attempted jobs.
 delete from email_jobs j using email_campaigns a,courses b
 where j.status='queued' and j.attempts=0 and a.id=j.campaign_id and b.id=a.course_id
 and (not a.enabled or b.free_webinar_at is null or b.free_webinar_at<=now()
 or (a.days is not null and j.due<>email_due(b.free_webinar_at,a.days,a.at_time)));
 select a.*, f.search_revision as rev, b.free_webinar_at as webinar,
 case when a.days is not null then email_due(b.free_webinar_at,a.days,a.at_time) else a.due end as target
 into c from email_campaigns a join courses b on b.id=a.course_id
 join course_free_students f on f.course_id=a.course_id join email_settings s on s.course_id=a.course_id
 where a.enabled and b.free_webinar_at>now() and
 (a.step like 'manual:%' or not s.paused) and
 ((a.step='welcome' and (a.processed is null or a.revision is distinct from f.search_revision))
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
 nullif(trim(coalesce(r->>'applicantId',r->>'customerId')),'') as person
 from course_free_students f cross join lateral jsonb_array_elements(f.rows) r where f.course_id=c.course_id
 ), candidates as materialized (
 select *,count(*) over(partition by address) copies from roster
 ), eligible as materialized (
 select address,coalesce('id:'||person,'email:'||address) as identity_key,applied,recipient_name
 from candidates x where copies=1 and address ~ '^[^[:space:]@,;<>]+@[^[:space:]@,;<>]+\.[^[:space:]@,;<>]+$'
 and (c.recipient_filter is null or c.recipient_filter ? address)
 and not exists(select from email_suppressions where email=address)
 and ((c.step='welcome' and applied between c.activated and now())
 or (c.step<>'welcome' and applied<=c.target and exists(select from email_consents where course_id=c.course_id and email=address and granted_at<=c.target)))
 ), refreshed as (
 update email_jobs j set revision=c.rev,recipient_name=e.recipient_name
 from eligible e where j.campaign_id=c.id and j.status='queued'
 and j.revision is distinct from c.rev and j.email=e.address and j.applicant=e.identity_key
 )
 insert into email_jobs(course_id,campaign_id,email,applicant,due,revision,recipient_name,template_id,content_title)
 select c.course_id,c.id,address,identity_key,coalesce(c.target,applied),c.rev,recipient_name,c.template_id,coalesce(c.content->>'subject','')
 from eligible where c.step='welcome' or c.processed is distinct from c.target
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
 and a.activated=approved and a.enabled and b.free_webinar_at=webinar and webinar>now() and j.revision=f.search_revision
 and (a.step like 'manual:%' or not s.paused) and (a.days is null or j.due=email_due(webinar,a.days,a.at_time))
 and not exists(select from email_suppressions where email=j.email)
 and (a.step='welcome' or exists(select from email_consents where course_id=j.course_id and email=j.email and granted_at<=now()));
 return found;
end $$;

alter table public.email_campaigns drop constraint email_welcome_schedule;
do $$
begin
 if not exists(select from public.email_campaigns where step='welcome_nurture') then
   alter table public.email_campaigns drop column delay_minutes;
 end if;
end $$;
notify pgrst,'reload schema';
commit;

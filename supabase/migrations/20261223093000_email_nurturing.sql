create table public.email_settings (
 course_id uuid primary key references public.courses on delete cascade,
 chat text not null default '', application text not null default '', paused boolean not null default true,
 sync_by uuid, sync_started timestamptz, synced_at timestamptz, sync_error text
);
create table public.email_templates (
 id uuid primary key default gen_random_uuid(), course_id uuid not null references public.courses on delete cascade,
 content jsonb not null, tested text, draft_schedule jsonb, updated_at timestamptz not null default now(), unique(course_id,id)
);
create table public.email_campaigns (
 id uuid primary key default gen_random_uuid(), course_id uuid not null references public.courses on delete cascade,
 template_id uuid not null, content jsonb not null, step text not null,
 days integer check(days between 0 and 365), at_time time, due timestamptz,
 enabled boolean not null default true, activated timestamptz not null default now(),
 processed timestamptz, revision uuid, approved_by uuid not null,
 recipient_filter jsonb check (recipient_filter is null or
   (step like 'manual:%' and jsonb_typeof(recipient_filter)='object' and recipient_filter <> '{}'::jsonb)),
 foreign key(course_id,template_id) references public.email_templates(course_id,id),
 unique(course_id,step), unique(course_id,id)
);
create table public.email_consents (
 id uuid primary key default gen_random_uuid(),course_id uuid not null references public.courses on delete cascade,
 email text not null, granted_at timestamptz not null check(granted_at<=now()),source text not null check(length(trim(source))>0),
 version text not null check(length(trim(version))>0), recorded_by uuid not null, recorded_at timestamptz not null default now(),
 unique(course_id,email,granted_at)
);
create table public.email_suppressions (
 email text primary key, reason text not null, created_at timestamptz not null default now()
);
create table public.email_jobs (
 id uuid primary key default gen_random_uuid(), token uuid unique not null default gen_random_uuid(),
 course_id uuid not null, campaign_id uuid not null, applicant text not null, email text not null, recipient_name text,
 template_id uuid not null, content_title text not null, sent_subject text, sent_body text,
 due timestamptz not null, status text not null default 'queued'
 check(status in ('queued','sending','accepted','delivered','bounced','complained','failed','unsubscribed')),
 sent_at timestamptz, ses_id text unique, error text, links jsonb not null default '[]', lease uuid,
 leased_until timestamptz, attempts int not null default 0, started timestamptz, revision uuid,
 foreign key(course_id,campaign_id) references public.email_campaigns(course_id,id) on delete cascade,
 foreign key(course_id,template_id) references public.email_templates(course_id,id),
 unique(campaign_id,email),unique(campaign_id,applicant)
);
create index email_pending on public.email_jobs(due,id) where status='queued';
create index email_sending on public.email_jobs(started) where status='sending';
create index email_course on public.email_jobs(course_id,id);
create table public.email_events (
 id uuid primary key default gen_random_uuid(), job_id uuid not null references public.email_jobs on delete cascade,
 kind text not null, link text, occurred_at timestamptz not null default now(), provider_event text unique
);
create index email_job_events on public.email_events(job_id,occurred_at);
create table public.email_dispatch (
 singleton boolean primary key default true check(singleton), available_at timestamptz not null default now()
);
insert into public.email_dispatch default values;

do $$
declare t text;
begin
 foreach t in array array['email_settings','email_templates','email_campaigns','email_consents','email_suppressions','email_jobs','email_events','email_dispatch'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 execute format('grant all on public.%I to service_role',t);
 end loop;
end $$;

create function public.email_due(webinar timestamptz, days int, at_time time) returns timestamptz
 language sql stable set search_path=public as $$
 select (((webinar at time zone 'Asia/Seoul')::date - days) + at_time) at time zone 'Asia/Seoul'
$$;

-- Reserve only enabled courses. Concurrent cron runs must not refresh the
-- same external roster twice. A failed attempt is retried on the next tick.
create function public.email_sync_claim() returns table(course_id uuid, sync_by uuid, sync_started timestamptz)
 language sql set search_path=public as $$
 with candidates as (
   select s.course_id from email_settings s join courses c on c.id=s.course_id
   where s.sync_by is not null and not s.paused and c.free_webinar_at>now()
   and coalesce(s.sync_started,'-infinity')<now()-interval '50 seconds'
   and exists(select from email_campaigns a where a.course_id=s.course_id and a.enabled and a.step not like 'manual:%')
   order by s.sync_started nulls first,s.course_id limit 12 for update of s skip locked
 )
 update email_settings s set sync_started=now() from candidates r where s.course_id=r.course_id
 returning s.course_id,s.sync_by,s.sync_started
$$;

-- One due step per transaction. The source revision invalidates any unsent snapshot.
create function public.email_enqueue() returns uuid language plpgsql set search_path=public as $$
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

create function public.email_claim(batch_size int) returns setof public.email_jobs language plpgsql set search_path=public as $$
begin
 update email_jobs set status='failed',error='SES 수락 여부 미확인 · 이벤트 대조 필요'
 where status='sending' and started<now()-interval '10 minutes';
 if not exists(select from email_dispatch where available_at<=clock_timestamp() for update skip locked) then return; end if;
 return query with picked as (
 select j.id from email_jobs j join email_campaigns a on a.id=j.campaign_id
 join courses b on b.id=j.course_id join email_settings s on s.course_id=j.course_id
 join course_free_students f on f.course_id=j.course_id
 where j.status='queued' and j.due<=now() and coalesce(j.leased_until,'-infinity')<=now()
 and a.enabled and b.free_webinar_at>now() and (a.step like 'manual:%' or not s.paused)
 and j.revision=f.search_revision and (a.days is null or j.due=email_due(b.free_webinar_at,a.days,a.at_time))
 order by (a.step='welcome') desc,j.due,j.id limit least(50,greatest(1,batch_size)) for update of j skip locked
 ) update email_jobs j set lease=gen_random_uuid(),leased_until=now()+interval '2 minutes'
 from picked where j.id=picked.id returning j.*;
 if found then update email_dispatch set available_at=clock_timestamp()+interval '1 second'; end if;
end $$;

create function public.email_begin(job uuid,claim uuid,urls jsonb,webinar timestamptz,approved timestamptz,subject_line text,body_copy text) returns boolean language plpgsql set search_path=public as $$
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

create function public.email_event(job uuid, event_kind text, event_time timestamptz, event_key text, message_id text, hard boolean)
 returns void language plpgsql set search_path=public as $$
declare j email_jobs;
begin
 select * into strict j from email_jobs where id=job for update;
 if j.ses_id is not null and j.ses_id<>message_id then raise exception 'SES message mismatch'; end if;
 insert into email_events(job_id,kind,occurred_at,provider_event) values(job,event_kind,event_time,event_key) on conflict do nothing;
 if not found then return; end if;
 update email_jobs set ses_id=coalesce(ses_id,message_id),sent_at=case when event_kind='failed' then sent_at else coalesce(sent_at,started,event_time) end,
 status=case when status in ('unsubscribed','complained') then status
 when event_kind='complained' then event_kind when status='bounced' then status
 when status='delivered' and event_kind in ('accepted','failed') then status else event_kind end,
 error=case when event_kind='failed' then 'SES 발송 거절' else null end where id=job;
 if hard or event_kind in ('complained','unsubscribed') then
 insert into email_suppressions(email,reason) values(j.email,event_kind) on conflict do nothing;
 update email_jobs set status=case when event_kind='unsubscribed' then 'unsubscribed' else 'failed' end,error=event_kind
 where email=j.email and status='queued';
 end if;
end $$;
do $$
declare f regprocedure;
begin
 for f in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace and proname in ('email_due','email_enqueue','email_claim','email_begin','email_event','email_sync_claim') loop
 execute format('revoke all on function %s from public,anon,authenticated',f);
 execute format('grant execute on function %s to service_role',f);
 end loop;
end $$;
notify pgrst,'reload schema';

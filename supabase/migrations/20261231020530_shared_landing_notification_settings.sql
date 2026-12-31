create table public.course_ad_notice_settings (
  course_id uuid primary key references public.courses(id) on delete cascade,
  notify_alimtalk boolean not null default false,
  notify_lms boolean not null default false,
  alimtalk_template text not null default 'new_free_comp',
  lms_template text not null default 'lms_biz_comp_info',
  free_chat_code text not null default '',
  notification_schedule jsonb not null default '[]'::jsonb check (jsonb_typeof(notification_schedule)='array')
);
alter table public.course_ad_notice_settings enable row level security;
revoke all on public.course_ad_notice_settings from public,anon,authenticated;
grant select,insert,update,delete on public.course_ad_notice_settings to service_role;

insert into public.course_ad_notice_settings(course_id,notify_alimtalk,notify_lms,free_chat_code,notification_schedule)
select course_id,notify_alimtalk,notify_lms,free_chat_code,notification_schedule from public.course_ad_landings where variant='domestic';

create or replace view public.ad_notice_rules with (security_invoker=true) as
select l.course_id, r->>'slot' slot, ch channel,
  jsonb_build_object('name',c.name,'free_webinar_at',c.free_webinar_at,'free_kakao_room_1_short_link',c.free_kakao_room_1_short_link,
    'code',l.free_chat_code,'template',r->>ch,'time',r->>'time') config,
  (r->>(ch||'Since'))::timestamptz since_at,
  case when r->>'slot'='hour_before' then c.free_webinar_at - interval '1 hour'
       when r->>'slot'<>'60' then
    (((c.free_webinar_at at time zone 'Asia/Seoul')::date - (r->>'slot')::int) + (r->>'time')::time) at time zone 'Asia/Seoul' end fixed_at
from public.course_ad_notice_settings l join public.courses c on c.id=l.course_id
cross join lateral jsonb_array_elements(l.notification_schedule) r
cross join (values ('alimtalk'),('lms')) channels(ch)
where r->>(ch||'Since') is not null and c.free_webinar_at is not null;

create or replace view public.ad_notice_candidates with (security_invoker=true) as
select r.course_id,r.slot,r.channel,r.config,a.kakao_id,a.applicant_name,a.phone,t.due_at
from public.ad_notice_rules r join public.course_ad_applications a on a.course_id=r.course_id and a.variant in ('domestic','google')
cross join lateral (select coalesce(r.fixed_at,date_trunc('minute',a.applied_at + interval '59.999999 seconds')+interval '60 minutes') as due_at) t
where a.applied_at < t.due_at and t.due_at >= r.since_at and (r.slot <> '60' or a.applied_at >= r.since_at)
and t.due_at >= now()-interval '10 minutes'
and not exists (select 1 from public.ad_notice_claims x where (x.course_id,x.kakao_id,x.slot,x.channel)=(r.course_id,a.kakao_id,r.slot,r.channel));

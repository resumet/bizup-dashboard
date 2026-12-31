alter table public.course_ad_notice_settings
  add column started_at timestamptz,
  add column revision uuid not null default gen_random_uuid();

-- Preserve existing active schedules, including previously eligible applications.
update public.course_ad_notice_settings l set started_at='epoch'
where notify_alimtalk or notify_lms or exists (
  select 1 from jsonb_array_elements(l.notification_schedule) r
  where r->>'alimtalkSince' is not null or r->>'lmsSince' is not null
);

create or replace view public.ad_notice_rules with (security_invoker=true) as
select l.course_id, r->>'slot' slot, ch channel,
  jsonb_build_object('name',c.name,'free_webinar_at',c.free_webinar_at,'free_kakao_room_1_short_link',c.free_kakao_room_1_short_link,
    'code',l.free_chat_code,'template',r->>ch,'time',r->>'time') config,
  greatest(l.started_at,(r->>(ch||'Since'))::timestamptz) since_at,
  case when r->>'slot'='hour_before' then c.free_webinar_at - interval '1 hour'
       when r->>'slot'<>'60' then
    (((c.free_webinar_at at time zone 'Asia/Seoul')::date - (r->>'slot')::int) + (r->>'time')::time) at time zone 'Asia/Seoul' end fixed_at
from public.course_ad_notice_settings l join public.courses c on c.id=l.course_id
cross join lateral jsonb_array_elements(l.notification_schedule) r
cross join (values ('alimtalk'),('lms')) channels(ch)
where l.started_at is not null and r->>(ch||'Since') is not null and c.free_webinar_at is not null;

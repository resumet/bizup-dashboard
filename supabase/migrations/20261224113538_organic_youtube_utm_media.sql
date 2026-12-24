alter table public.course_landing_utms add column if not exists medium_alias text
  check (char_length(medium_alias) between 1 and 150 and medium_alias = btrim(medium_alias));

with media(code, label) as (values ('OO8PAj','유튜브-오늘의사장님'), ('xwFZU2','유튜브-퇴근후부업'))
update public.course_landing_utms u set medium = media.label, updated_at = now()
from media where u.channel = '오가닉' and u.medium = media.code
and not exists (select 1 from public.course_landing_utms x where x.course_id=u.course_id
  and x.channel=u.channel and x.referral_code=u.referral_code and x.medium=media.label);

with media(code, label) as (values ('OO8PAj','유튜브-오늘의사장님'), ('xwFZU2','유튜브-퇴근후부업')),
landing as (select distinct course_id, split_part(url,'?',1) as base from public.course_landing_utms
  where split_part(url,'?',1) = 'https://www.bizupclass.com/free-courses/fa51c466-5177-430b-b1b8-9aa391341fa2')
insert into public.course_landing_utms(course_id,channel,referral_code,medium,url)
select course_id,'오가닉','비즈업클래스',label,base || '?channel=organic&media=' || code
from landing cross join media
on conflict (course_id,channel,referral_code,medium) do nothing;

alter table public.courses
  add column google_ad_short_link text not null default '',
  add column kakao_ad_short_link text not null default '',
  add column naver_ad_short_link text not null default '';

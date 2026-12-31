alter table public.course_ad_landings
  add column signup_url text not null default '',
  add column signup_source text,
  add constraint course_ad_landings_signup_source_check check (
    signup_source is null or (variant = 'google' and signup_source = 'google')
    or (variant = 'domestic' and signup_source in ('naver','kakao'))
  );

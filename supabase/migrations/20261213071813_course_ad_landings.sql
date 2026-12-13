create table public.course_ad_landings (
  course_id uuid not null references public.courses(id) on delete cascade,
  variant text not null check (variant in ('google','domestic')),
  image_url text not null,
  published boolean not null default false,
  revision uuid not null default gen_random_uuid(),
  primary key (course_id, variant)
);

create table public.course_ad_applications (
  course_id uuid not null,
  variant text not null,
  kakao_id text not null,
  applicant_name text not null,
  phone text not null,
  applied_at timestamptz not null default now(),
  source text not null,
  medium text not null,
  campaign text not null,
  placement text not null,
  marketing_consent boolean not null,
  consent_version text not null,
  primary key (course_id, kakao_id),
  foreign key (course_id, variant) references public.course_ad_landings(course_id, variant) on delete cascade
);
create index course_ad_applications_course_time on public.course_ad_applications(course_id, applied_at desc);
alter table public.course_ad_landings enable row level security;
alter table public.course_ad_applications enable row level security;
revoke all on public.course_ad_landings, public.course_ad_applications from public, anon, authenticated;
grant select, insert, update, delete on public.course_ad_landings, public.course_ad_applications to service_role;

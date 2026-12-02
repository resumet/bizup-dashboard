alter table public.instructor_contracts
  add column public_enabled boolean not null default false,
  add column public_code text not null unique
    default translate(encode(uuid_send(gen_random_uuid()), 'base64'), '+/=', '-_');

grant update (public_enabled) on public.instructor_contracts to service_role;

alter table public.webinar_chat_warmups
  add column image_webp_2 bytea check (octet_length(image_webp_2) between 1 and 4194304),
  add column image_webp_3 bytea check (octet_length(image_webp_3) between 1 and 4194304),
  add column has_image_2 boolean generated always as (image_webp_2 is not null) stored,
  add column has_image_3 boolean generated always as (image_webp_3 is not null) stored;

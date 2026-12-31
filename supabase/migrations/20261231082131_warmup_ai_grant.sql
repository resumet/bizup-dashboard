alter table public.warmup_campaigns
  add column ai_key_hash text,
  add column ai_issued_by uuid,
  add column ai_expires_at timestamptz;

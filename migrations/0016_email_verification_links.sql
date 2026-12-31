-- Single-use Client email verification links and resend rate limits.
-- Apply this file to Neon production on merge.

create table if not exists email_verification_uses (
  token_hash  text primary key,
  email       text not null,
  used_at     timestamptz not null default now()
);

create table if not exists verification_resend_limits (
  email         text primary key,
  last_sent_at  timestamptz not null default now(),
  send_count    integer not null default 1
);

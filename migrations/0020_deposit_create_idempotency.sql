-- Client deposit-request create idempotency.
-- Apply this file to Neon production on merge (also applied automatically
-- by `npm run db:migrate` / PGLite startup).
-- Duplicate open requests are rejected in application logic so this migration
-- stays safe if older rows already share a Client, currency, and amount.

alter table deposit_requests add column if not exists idempotency_key text;

create unique index if not exists deposit_requests_client_idempotency_uidx
  on deposit_requests (client_id, idempotency_key)
  where idempotency_key is not null;

create index if not exists deposit_requests_client_created_idx
  on deposit_requests (client_id, currency, amount, created_at desc);

-- Unified multi-currency customer wallet, MT5-style accounts, ledger, and review queues.

alter table "user" add column if not exists "phoneCountryCode" text;

alter table clients add column if not exists verification_status text not null default 'pending';
alter table clients add column if not exists account_status text not null default 'active';

update clients
set account_status = case when status = 'restricted' then 'restricted' else coalesce(account_status, 'active') end
where account_status is null or account_status = 'active';

create table if not exists customer_wallets (
  client_id       text primary key references clients (id),
  local_currency  text not null,
  created_at      timestamptz not null default now()
);

create table if not exists wallet_balances (
  client_id   text not null references clients (id),
  currency    text not null,
  available   numeric(18, 4) not null default 0,
  locked      numeric(18, 4) not null default 0,
  primary key (client_id, currency)
);

create table if not exists mt5_accounts (
  id          text primary key,
  client_id   text not null references clients (id),
  login       text not null unique,
  kind        text not null check (kind in ('demo', 'real', 'standard')),
  leverage    integer not null default 100,
  currency    text not null default 'USD',
  balance     numeric(18, 4) not null default 0,
  equity      numeric(18, 4) not null default 0,
  status      text not null default 'active',
  created_at  timestamptz not null default now()
);

create index if not exists mt5_accounts_client_idx on mt5_accounts (client_id, created_at);

create table if not exists ledger_entries (
  id                text primary key,
  ref               text not null unique,
  client_id         text not null references clients (id),
  category          text not null,
  currency          text not null,
  amount            numeric(18, 4) not null,
  status            text not null default 'completed',
  counterparty      text,
  mt5_account_id    text,
  note              text,
  actor_id          text,
  actor_name        text,
  idempotency_key   text unique,
  created_at        timestamptz not null default now()
);

create index if not exists ledger_client_created_idx on ledger_entries (client_id, created_at desc);

create table if not exists transfer_intents (
  id                text primary key,
  idempotency_key   text not null unique,
  client_id         text not null references clients (id),
  kind              text not null,
  status            text not null,
  payload           text not null,
  result            text,
  created_at        timestamptz not null default now()
);

create table if not exists deposit_requests (
  id              text primary key,
  ref             text not null unique,
  client_id       text not null references clients (id),
  currency        text not null,
  amount          numeric(18, 4) not null,
  status          text not null default 'pending',
  proof_name      text,
  proof_data      text,
  auto_mt5_id     text,
  decided_by      text,
  decided_at      timestamptz,
  decision_note   text,
  created_at      timestamptz not null default now()
);

create table if not exists withdrawal_requests (
  id              text primary key,
  ref             text not null unique,
  client_id       text not null references clients (id),
  currency        text not null,
  amount          numeric(18, 4) not null,
  destination     text not null,
  status          text not null default 'pending',
  payout_ref      text,
  decided_by      text,
  decided_at      timestamptz,
  decision_note   text,
  created_at      timestamptz not null default now()
);

create table if not exists verification_submissions (
  id          text primary key,
  client_id   text not null references clients (id),
  doc_type    text not null,
  details     text not null,
  file_name   text,
  file_data   text,
  created_at  timestamptz not null default now()
);

create table if not exists verification_decisions (
  id              text primary key,
  client_id       text not null references clients (id),
  submission_id   text,
  decision        text not null,
  note            text,
  actor_id        text not null,
  actor_name      text not null,
  created_at      timestamptz not null default now()
);

create table if not exists payment_accounts (
  id              text primary key,
  admin_user_id   text,
  currency        text not null,
  label           text not null,
  details         text not null,
  created_at      timestamptz not null default now()
);

create table if not exists support_tickets (
  id          text primary key,
  client_id   text not null references clients (id),
  subject     text not null,
  status      text not null default 'open',
  created_at  timestamptz not null default now()
);

create table if not exists support_messages (
  id          text primary key,
  ticket_id   text not null references support_tickets (id),
  author_id   text not null,
  author_name text not null,
  body        text not null,
  created_at  timestamptz not null default now()
);

create table if not exists fx_rate_cache (
  pair        text primary key,
  rate        numeric(18, 8) not null,
  fetched_at  timestamptz not null default now()
);

create table if not exists payment_webhook_events (
  id          text primary key,
  event_id    text not null unique,
  deposit_ref text not null,
  amount      numeric(18, 4) not null,
  created_at  timestamptz not null default now()
);

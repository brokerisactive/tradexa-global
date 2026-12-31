-- Client Real-wallet deposit requests: payment methods, per-Client payment
-- details, a 2-hour payment window, receipts, and in-app notifications.
-- Apply this file to Neon production on merge (also applied automatically
-- by `npm run db:migrate` / PGLite startup).

create table if not exists payment_methods (
  id          text primary key,
  name        text not null unique,
  active      boolean not null default true,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now()
);

insert into payment_methods (id, name, active, sort_order)
values
  ('pm-bank-transfer', 'Bank transfer', true, 1),
  ('pm-agent-cash', 'Agent / Cash', true, 2)
on conflict (id) do nothing;

alter table payment_accounts add column if not exists method_id text;

create table if not exists client_payment_details (
  id              text primary key,
  client_id       text not null references clients (id),
  currency        text,
  method_id       text,
  label           text not null,
  details         text not null,
  set_by_user_id  text not null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists client_payment_details_client_idx
  on client_payment_details (client_id, currency, method_id);

alter table deposit_requests add column if not exists payment_method_id text;
alter table deposit_requests add column if not exists payment_method_name text;
alter table deposit_requests add column if not exists payment_label text;
alter table deposit_requests add column if not exists payment_details text;
alter table deposit_requests add column if not exists payment_window_started_at timestamptz;
alter table deposit_requests add column if not exists expires_at timestamptz;
alter table deposit_requests add column if not exists receipt_uploaded_at timestamptz;

update deposit_requests
set status = 'receipt_uploaded'
where status = 'pending' and proof_data is not null;

update deposit_requests
set status = 'awaiting_payment'
where status = 'pending' and proof_data is null;

update deposit_requests
set status = 'confirmed'
where status = 'approved';

create table if not exists app_notifications (
  id                  text primary key,
  recipient_user_id   text not null,
  kind                text not null,
  title               text not null,
  body                text not null,
  href                text,
  deposit_id          text,
  read_at             timestamptz,
  created_at          timestamptz not null default now()
);

create index if not exists app_notifications_recipient_idx
  on app_notifications (recipient_user_id, created_at desc);

-- Multi-referrer codes per Admin + signal rules + non-signal rule

-- Allow multiple referrer codes per admin (move from single column)
create table if not exists referrer_codes (
  id            text primary key,
  admin_user_id text not null references staff (user_id),
  code          text not null unique,
  wallet_address text,
  wallet_type   text,
  created_at    timestamptz not null default now()
);

create index if not exists referrer_codes_admin_idx on referrer_codes (admin_user_id);

-- Link clients to the specific referrer code used
alter table clients add column if not exists referrer_code_id text references referrer_codes (id);

-- Signal trade rules (set when Admin creates a signal)
alter table signals add column if not exists rule_direction text check (rule_direction in ('increase', 'decrease'));
alter table signals add column if not exists rule_percent numeric;
alter table signals add column if not exists rule_interval_minutes integer;

-- Non-signal trade rule (set by TwinkleTechnician)
create table if not exists non_signal_rule (
  id                    text primary key default 'default',
  direction             text check (direction in ('increase', 'decrease')),
  percent               numeric,
  interval_minutes      integer,
  updated_at            timestamptz not null default now()
);

insert into non_signal_rule (id, direction, percent, interval_minutes)
values ('default', 'increase', 0, 60)
on conflict (id) do nothing;

-- Track applied adjustments on trades for background processing
alter table orders add column if not exists signal_id text;
alter table orders add column if not exists last_rule_applied_at timestamptz;
alter table orders add column if not exists rule_base_amount numeric;

-- Two books per client: a demo book with virtual cash, and a real book that starts empty.
create table if not exists wallets (
  client_id text not null references clients (id),
  kind      text not null check (kind in ('demo', 'real')),
  cash      numeric(18, 4) not null,
  primary key (client_id, kind)
);

insert into wallets (client_id, kind, cash)
select id, 'demo', cash from clients
on conflict (client_id, kind) do nothing;

insert into wallets (client_id, kind, cash)
select id, 'real', 0 from clients
on conflict (client_id, kind) do nothing;

alter table orders add column if not exists wallet text not null default 'demo';
alter table fills add column if not exists wallet text not null default 'demo';
alter table client_positions add column if not exists wallet text not null default 'demo';

alter table client_positions drop constraint if exists client_positions_pkey;
alter table client_positions add primary key (client_id, wallet, symbol);

create table if not exists deposits (
  id         text primary key,
  client_id  text not null references clients (id),
  amount     numeric(18, 4) not null,
  created_at timestamptz not null default now()
);

create table if not exists signals (
  id           text primary key,
  symbol       text not null,
  name         text not null,
  side         text not null check (side in ('buy', 'sell')),
  conviction   text not null check (conviction in ('watch', 'act')),
  note         text,
  author_id    text,
  author_name  text not null,
  status       text not null check (status in ('open', 'closed')) default 'open',
  created_at   timestamptz not null default now()
);

insert into signals (id, symbol, name, side, conviction, note, author_name, status)
values
  ('sig-aapl', 'AAPL', 'Apple Inc.', 'buy', 'act', 'Hold above the open. Size to the book you are on.', 'Tradexa desk', 'open'),
  ('sig-spy', 'SPY', 'SPDR S&P 500', 'buy', 'watch', 'Index bid. Follow only if the real book is funded.', 'Tradexa desk', 'open')
on conflict (id) do nothing;

create index if not exists orders_wallet_idx on orders (client_id, wallet, created_at desc);
create index if not exists signals_open_idx on signals (status, created_at desc);

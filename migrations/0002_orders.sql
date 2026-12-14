-- Paper order book. One shared desk, no client identities.
create table if not exists desk (
  id         text primary key,
  cash       numeric(18, 4) not null,
  created_at timestamptz not null default now()
);

insert into desk (id, cash)
values ('northline', 100000)
on conflict (id) do nothing;

create table if not exists orders (
  id          text primary key,
  symbol      text not null,
  name        text not null,
  side        text not null check (side in ('buy', 'sell')),
  order_type  text not null check (order_type in ('market', 'limit')),
  qty         numeric(18, 6) not null,
  limit_price numeric(18, 4),
  filled_qty  numeric(18, 6) not null default 0,
  avg_fill    numeric(18, 4),
  status      text not null check (status in ('working', 'filled', 'cancelled', 'rejected')),
  reason      text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists orders_status_idx on orders (status, created_at);
create index if not exists orders_created_idx on orders (created_at desc);

create table if not exists fills (
  id         text primary key,
  order_id   text not null references orders (id),
  symbol     text not null,
  side       text not null,
  qty        numeric(18, 6) not null,
  price      numeric(18, 4) not null,
  created_at timestamptz not null default now()
);

create index if not exists fills_created_idx on fills (created_at desc);

create table if not exists positions (
  symbol    text primary key,
  name      text not null,
  shares    numeric(18, 6) not null,
  avg_price numeric(18, 4) not null
);

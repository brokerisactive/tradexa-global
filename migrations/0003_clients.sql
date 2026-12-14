-- Named client accounts. Orders, fills, and positions belong to a client.
create table if not exists clients (
  id         text primary key,
  code       text not null unique,
  name       text not null,
  status     text not null check (status in ('active', 'restricted')),
  cash       numeric(18, 4) not null,
  created_at timestamptz not null default now()
);

insert into clients (id, code, name, status, cash)
values
  ('ada', 'NL-1842', 'Ada Okonkwo', 'active', 100000),
  ('jonah', 'NL-2207', 'Jonah Hale', 'active', 100000),
  ('priya', 'NL-3091', 'Priya Shah', 'active', 100000)
on conflict (id) do nothing;

alter table orders add column if not exists client_id text references clients (id);
alter table fills add column if not exists client_id text references clients (id);

update orders set client_id = 'ada' where client_id is null;

update fills f
set client_id = o.client_id
from orders o
where f.order_id = o.id
  and f.client_id is null;

alter table orders alter column client_id set not null;
alter table fills alter column client_id set not null;

create table if not exists client_positions (
  client_id text not null references clients (id),
  symbol    text not null,
  name      text not null,
  shares    numeric(18, 6) not null,
  avg_price numeric(18, 4) not null,
  primary key (client_id, symbol)
);

insert into client_positions (client_id, symbol, name, shares, avg_price)
select 'ada', symbol, name, shares, avg_price
from positions
on conflict (client_id, symbol) do nothing;

-- If the old shared desk already traded, Ada inherits that cash and those shares.
update clients
set cash = (select cash from desk where id = 'northline')
where id = 'ada'
  and exists (select 1 from positions where shares > 0);

create index if not exists orders_client_idx on orders (client_id, created_at desc);

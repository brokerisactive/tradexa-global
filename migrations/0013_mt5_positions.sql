-- Real and Standard MT5 accounts keep their own positions, separate from Demo.
create table if not exists mt5_positions (
  account_id  text not null references mt5_accounts (id),
  client_id   text not null references clients (id),
  symbol      text not null,
  name        text not null,
  shares      numeric(18, 6) not null,
  avg_price   numeric(18, 4) not null,
  primary key (account_id, symbol)
);

create index if not exists mt5_positions_client_idx on mt5_positions (client_id, account_id);

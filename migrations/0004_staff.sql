-- Staff roles and care notes. Clients may be linked to a signed-in user.
alter table clients add column if not exists user_id text;
alter table clients add column if not exists email text;

create unique index if not exists clients_user_id_idx on clients (user_id) where user_id is not null;

create table if not exists staff (
  user_id    text primary key,
  role       text not null check (role in ('admin', 'support')),
  name       text,
  email      text,
  created_at timestamptz not null default now()
);

create table if not exists client_notes (
  id          text primary key,
  client_id   text not null references clients (id),
  author_id   text not null,
  author_name text,
  body        text not null,
  created_at  timestamptz not null default now()
);

create index if not exists client_notes_client_idx on client_notes (client_id, created_at desc);

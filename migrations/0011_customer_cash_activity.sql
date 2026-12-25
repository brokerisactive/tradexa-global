-- Customer dashboard cash activity. Existing funding rows stay deposits.
alter table deposits add column if not exists kind text not null default 'deposit';
alter table deposits add column if not exists status text not null default 'completed';
alter table deposits add column if not exists wallet text not null default 'real';

create index if not exists deposits_client_created_idx on deposits (client_id, created_at desc);

-- Record who adjusted a wallet and why. Existing funding rows stay valid.
alter table deposits add column if not exists note text;
alter table deposits add column if not exists actor_id text;
alter table deposits add column if not exists actor_name text;

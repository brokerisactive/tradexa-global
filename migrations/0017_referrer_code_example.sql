-- TwinkleTechnician can publish one Admin referrer code as an Open an account hint.
-- Apply this file to Neon production on merge.

create table if not exists app_settings (
  key         text primary key,
  value       text,
  updated_at  timestamptz not null default now()
);

insert into app_settings (key, value)
values ('referrer_code_example', null)
on conflict (key) do nothing;

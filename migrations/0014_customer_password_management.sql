-- TwinkleTechnician can set customer passwords, force a change at next login,
-- and keep an audit trail. Existing hashes stay unreadable.

alter table "user" add column if not exists must_change_password boolean not null default false;
alter table "user" add column if not exists password_changed_by_staff_at timestamptz;

create table if not exists password_audit_log (
  id                 text primary key,
  actor_user_id      text not null,
  actor_name         text,
  customer_user_id   text not null,
  client_id          text,
  action             text not null,
  created_at         timestamptz not null default now()
);

create index if not exists password_audit_customer_idx
  on password_audit_log (customer_user_id, created_at desc);

create index if not exists password_audit_actor_idx
  on password_audit_log (actor_user_id, created_at desc);

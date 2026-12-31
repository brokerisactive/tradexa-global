-- Configurable payment-detail visibility window and who set each currency.
-- Apply this file to Neon production on merge (also applied automatically
-- by `npm run db:migrate` / PGLite startup).

alter table client_payment_details add column if not exists visible_hours integer not null default 2;
alter table client_payment_details add column if not exists set_by_role text;

update client_payment_details
set visible_hours = 2
where visible_hours is null or visible_hours < 1 or visible_hours > 72;

update client_payment_details d
set set_by_role = coalesce(
  (select s.role from staff s where s.user_id = d.set_by_user_id and s.role in ('admin', 'technician')),
  'admin'
)
where set_by_role is null or set_by_role not in ('admin', 'technician');

alter table deposit_requests add column if not exists payment_window_hours integer;
alter table deposit_requests add column if not exists payment_details_set_by_role text;
alter table deposit_requests add column if not exists payment_details_set_by_user_id text;
alter table deposit_requests add column if not exists payment_details_set_by_name text;

update deposit_requests
set payment_window_hours = 2
where payment_window_started_at is not null
  and payment_window_hours is null;

-- Expand roles and add referrer codes for Admin accounts.

alter table staff drop constraint if exists staff_role_check;
alter table staff add constraint staff_role_check check (role in ('technician', 'admin', 'support'));

alter table staff add column if not exists referrer_code text unique;

create index if not exists staff_referrer_idx on staff (referrer_code) where referrer_code is not null;

-- Optional: link clients to the admin who referred them
alter table clients add column if not exists referred_by text references staff (user_id);

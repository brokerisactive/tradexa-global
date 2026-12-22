-- Persist the TwinkleTechnician operator and finish referrer wiring.

alter table "user" add column if not exists pending_referrer_code text;

-- Copy any legacy single referrer codes into the multi-code table.
insert into referrer_codes (id, admin_user_id, code)
select 'legacy-' || s.user_id, s.user_id, s.referrer_code
from staff s
where s.referrer_code is not null
  and not exists (select 1 from referrer_codes rc where rc.code = s.referrer_code)
on conflict (id) do nothing;

-- Promote an existing TwinkleTechnician user even if they currently sit in staff
-- as admin/support or have no staff row at all.
insert into staff (user_id, role, name, email)
select u.id, 'technician', u.name, u.email
from "user" u
where lower(regexp_replace(coalesce(u.username, ''), '[^a-zA-Z0-9]', '', 'g')) = 'twinkletechnician'
   or lower(split_part(u.email, '@', 1)) = 'twinkletechnician'
   or lower(regexp_replace(coalesce(u.name, ''), '[^a-zA-Z0-9]', '', 'g')) = 'twinkletechnician'
   or lower(regexp_replace(coalesce(u."firstName", '') || coalesce(u.surname, ''), '[^a-zA-Z0-9]', '', 'g')) = 'twinkletechnician'
on conflict (user_id) do update
  set role = 'technician',
      name = excluded.name,
      email = excluded.email;

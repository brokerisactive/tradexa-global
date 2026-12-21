-- Extra profile fields for multi-step signup and multi-identifier login.
alter table "user" add column if not exists "firstName" text;
alter table "user" add column if not exists "surname" text;
alter table "user" add column if not exists "homeAddress" text;
alter table "user" add column if not exists "city" text;
alter table "user" add column if not exists "state" text;
alter table "user" add column if not exists "country" text;
alter table "user" add column if not exists "phone" text;
alter table "user" add column if not exists "username" text unique;

create index if not exists user_phone_idx on "user" ("phone") where "phone" is not null;
create index if not exists user_username_idx on "user" ("username") where "username" is not null;

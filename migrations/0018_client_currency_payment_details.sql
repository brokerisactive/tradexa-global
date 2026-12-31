-- One payment-details record per Client and wallet currency.
-- Apply this file to Neon production on merge (also applied automatically
-- by `npm run db:migrate` / PGLite startup).

alter table client_payment_details add column if not exists bank_name text;
alter table client_payment_details add column if not exists account_name text;
alter table client_payment_details add column if not exists account_number text;
alter table client_payment_details add column if not exists sort_code text;
alter table client_payment_details add column if not exists iban text;
alter table client_payment_details add column if not exists swift text;
alter table client_payment_details add column if not exists instructions text;

update client_payment_details
set
  bank_name = coalesce(nullif(btrim(bank_name), ''), nullif(btrim(label), '')),
  instructions = coalesce(nullif(btrim(instructions), ''), nullif(btrim(details), ''))
where bank_name is null
   or btrim(bank_name) = ''
   or instructions is null
   or btrim(instructions) = '';

update client_payment_details
set currency = upper(btrim(currency))
where currency is not null;

-- Keep the newest row when the same Client already has more than one record
-- for a currency. Older duplicates are removed before the unique index.
delete from client_payment_details a
using client_payment_details b
where a.client_id = b.client_id
  and a.currency is not null
  and b.currency is not null
  and a.currency = b.currency
  and (
    a.updated_at < b.updated_at
    or (a.updated_at = b.updated_at and a.id < b.id)
  );

-- General rows with no currency cannot be assigned to one wallet currency
-- without guessing, so they are removed rather than copied across currencies.
delete from client_payment_details
where currency is null or btrim(currency) = '';

alter table client_payment_details alter column currency set not null;

create unique index if not exists client_payment_details_client_currency_uidx
  on client_payment_details (client_id, currency);

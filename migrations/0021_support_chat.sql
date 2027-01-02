-- Support chat: read receipts, attachments, and conversation activity.

alter table support_tickets add column if not exists client_last_read_at timestamptz;
alter table support_tickets add column if not exists staff_last_read_at timestamptz;
alter table support_tickets add column if not exists closed_at timestamptz;
alter table support_tickets add column if not exists updated_at timestamptz not null default now();

alter table support_messages add column if not exists author_role text not null default 'client';
alter table support_messages add column if not exists attachment_name text;
alter table support_messages add column if not exists attachment_mime text;
alter table support_messages add column if not exists attachment_data text;

update support_messages m
set author_role = coalesce(
  (select s.role from staff s where s.user_id = m.author_id),
  'client'
)
where author_role = 'client'
  and exists (select 1 from staff s where s.user_id = m.author_id);

update support_tickets t
set updated_at = coalesce(
  (select max(m.created_at) from support_messages m where m.ticket_id = t.id),
  t.created_at
);

create index if not exists support_tickets_client_updated_idx
  on support_tickets (client_id, updated_at desc);

create index if not exists support_messages_ticket_created_idx
  on support_messages (ticket_id, created_at);

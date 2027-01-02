import { getSql } from "@/lib/db";
import { staffCanAccessClient } from "@/lib/deposit-flow";
import { appOrigin, sendDepositEmail } from "@/lib/deposit-mail.server";
import type { Viewer } from "@/lib/orders.types";
import {
  CLIENT_TICKET_CLOSED_SUBJECT,
  CLIENT_TICKET_OPENED_SUBJECT,
  STAFF_NEW_MESSAGE_SUBJECT,
  SUPPORT_ATTACHMENT_MAX_CHARS,
  chatSubjectFromBody,
  clientClosedEmailHtml,
  clientEmailEventFor,
  clientOpenedEmailHtml,
  clientSupportPortalPath,
  clientVisibleAuthorLabel,
  clientWasReopened,
  nextTicketStatusAfterClientMessage,
  staffNewMessageEmailHtml,
  staffSupportTicketPath,
  supportAttachmentLooksAllowed,
  supportAttachmentMime,
  supportAttachmentPath,
  supportStaffRecipientIds,
} from "@/lib/support-chat";

type TicketRow = {
  id: string;
  client_id: string;
  subject: string;
  status: string;
  created_at: Date | string;
  updated_at: Date | string | null;
  closed_at: Date | string | null;
  client_last_read_at: Date | string | null;
  staff_last_read_at: Date | string | null;
  client_name?: string | null;
  client_user_id?: string | null;
};

type MessageRow = {
  id: string;
  ticket_id: string;
  author_id: string;
  author_name: string;
  author_role: string | null;
  body: string;
  created_at: Date | string;
  attachment_name: string | null;
  attachment_mime: string | null;
  attachment_data: string | null;
};

export type SupportTicketView = {
  id: string;
  subject: string;
  status: string;
  client_id: string;
  client_name: string | null;
  created_at: string;
  updated_at: string;
  unread: number;
};

export type SupportMessageView = {
  id: string;
  author_name: string;
  author_label: string;
  body: string;
  created_at: string;
  from_support: boolean;
  attachment_name: string | null;
  attachment_url: string | null;
};

function stamp(value: Date | string | null | undefined) {
  if (value == null) return "";
  if (value instanceof Date) return value.toISOString();
  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : String(value);
}

function isStaffRole(role: string | null | undefined) {
  return role === "admin" || role === "technician" || role === "support";
}

async function clientOwnership(clientId: string) {
  const sql = await getSql();
  const rows = await sql<{
    name: string;
    email: string | null;
    user_id: string | null;
    referred_by: string | null;
    admin_user_id: string | null;
  }>`
    select c.name, coalesce(c.email, u.email) as email, c.user_id, c.referred_by, rc.admin_user_id
    from clients c
    left join "user" u on u.id = c.user_id
    left join referrer_codes rc on rc.id = c.referrer_code_id
    where c.id = ${clientId}
  `;
  if (!rows[0]) throw new Error("Unknown Client.");
  return rows[0];
}

async function assertTicketAccess(viewer: Viewer, ticket: { client_id: string }) {
  if (viewer.role === "client") {
    if (viewer.clientId !== ticket.client_id) throw new Error("That ticket is not yours.");
    return;
  }
  const owner = await clientOwnership(ticket.client_id);
  if (
    !staffCanAccessClient({
      role: viewer.role,
      staffUserId: viewer.userId,
      clientAdminUserId: owner.admin_user_id,
      referredBy: owner.referred_by,
    })
  ) {
    throw new Error("You can only manage Clients who used your Admin referrer code.");
  }
}

async function loadTicket(ticketId: string) {
  const sql = await getSql();
  const rows = await sql<TicketRow>`
    select t.id, t.client_id, t.subject, t.status, t.created_at, t.updated_at, t.closed_at,
           t.client_last_read_at, t.staff_last_read_at, c.name as client_name, c.user_id as client_user_id
    from support_tickets t
    join clients c on c.id = t.client_id
    where t.id = ${ticketId}
  `;
  if (!rows[0]) throw new Error("Unknown ticket.");
  return rows[0];
}

function parseAttachment(fileName: string | null | undefined, fileData: string | null | undefined) {
  const name = (fileName ?? "").trim();
  const data = (fileData ?? "").trim();
  if (!name && !data) return null;
  if (!name || !data) throw new Error("Attach both a file name and the file.");
  if (data.length > SUPPORT_ATTACHMENT_MAX_CHARS) throw new Error("Attachment is too large.");
  if (!supportAttachmentLooksAllowed(name, data)) throw new Error("Upload an image or PDF.");
  return {
    name: name.slice(0, 120),
    mime: supportAttachmentMime(name, data),
    data,
  };
}

async function insertMessage(input: {
  ticketId: string;
  viewer: Viewer;
  body: string;
  attachment: { name: string; mime: string; data: string } | null;
}) {
  const sql = await getSql();
  const id = crypto.randomUUID();
  await sql.query(
    `
    insert into support_messages (
      id, ticket_id, author_id, author_name, author_role, body,
      attachment_name, attachment_mime, attachment_data
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
    `,
    [
      id,
      input.ticketId,
      input.viewer.userId,
      input.viewer.name,
      input.viewer.role,
      input.body,
      input.attachment?.name ?? null,
      input.attachment?.mime ?? null,
      input.attachment?.data ?? null,
    ],
  );
  await sql.query(`update support_tickets set updated_at = now() where id = $1`, [input.ticketId]);
  return id;
}

async function staffRecipients(clientId: string) {
  const owner = await clientOwnership(clientId);
  const sql = await getSql();
  const technicians = await sql<{ user_id: string; email: string | null; role: string }>`
    select user_id, email, role from staff where role = 'technician'
  `;
  const adminId = owner.admin_user_id ?? owner.referred_by;
  const admin = adminId
    ? await sql<{ user_id: string; email: string | null; role: string }>`
        select user_id, email, role from staff where user_id = ${adminId}
      `
    : [];
  const ids = supportStaffRecipientIds({
    linkedAdminUserId: admin[0]?.user_id ?? adminId,
    linkedAdminRole: admin[0]?.role ?? null,
    technicianUserIds: technicians.map((row) => row.user_id),
  });
  const byId = new Map([...admin, ...technicians].map((row) => [row.user_id, row]));
  return {
    owner,
    recipients: ids.map((id) => byId.get(id)).filter((row): row is { user_id: string; email: string | null; role: string } => Boolean(row)),
  };
}

async function notifyStaffOfClientMessage(input: {
  clientId: string;
  ticketId: string;
  subject: string;
}) {
  const { owner, recipients } = await staffRecipients(input.clientId);
  const href = staffSupportTicketPath(input.ticketId);
  const link = `${appOrigin()}${href}`;
  const sql = await getSql();
  for (const recipient of recipients) {
    await sql.query(
      `
      insert into app_notifications (id, recipient_user_id, kind, title, body, href, deposit_id)
      values ($1,$2,$3,$4,$5,$6,$7)
      `,
      [
        crypto.randomUUID(),
        recipient.user_id,
        "support_message",
        "New client support message",
        `${owner.name} · ${input.subject}`,
        href,
        null,
      ],
    );
    if (recipient.email) {
      await sendDepositEmail({
        to: recipient.email,
        subject: `${STAFF_NEW_MESSAGE_SUBJECT}: ${input.subject}`,
        html: staffNewMessageEmailHtml({
          clientName: owner.name,
          subject: input.subject,
          reference: input.ticketId,
          link,
        }),
      }).catch((error) => console.error("[tradexa] support staff mail failed", error));
    }
  }
}

async function emailClientTicketEvent(input: {
  clientId: string;
  ticketId: string;
  subject: string;
  event: "opened" | "closed";
}) {
  if (!clientEmailEventFor(input.event)) return;
  const owner = await clientOwnership(input.clientId);
  if (!owner.email) return;
  const link = `${appOrigin()}${clientSupportPortalPath()}`;
  const opened = input.event === "opened";
  await sendDepositEmail({
    to: owner.email,
    subject: opened ? CLIENT_TICKET_OPENED_SUBJECT : CLIENT_TICKET_CLOSED_SUBJECT,
    html: opened
      ? clientOpenedEmailHtml({ reference: input.ticketId, subject: input.subject, link })
      : clientClosedEmailHtml({ reference: input.ticketId, subject: input.subject, link }),
  }).catch((error) => console.error("[tradexa] support client mail failed", error));
}

async function markTicketRead(ticketId: string, viewer: Viewer) {
  const sql = await getSql();
  if (viewer.role === "client") {
    await sql.query(`update support_tickets set client_last_read_at = now() where id = $1`, [ticketId]);
    return;
  }
  await sql.query(`update support_tickets set staff_last_read_at = now() where id = $1`, [ticketId]);
  await sql.query(
    `
    update app_notifications
    set read_at = now()
    where recipient_user_id = $1
      and kind = 'support_message'
      and href = $2
      and read_at is null
    `,
    [viewer.userId, staffSupportTicketPath(ticketId)],
  );
}

async function unreadForTicket(ticket: TicketRow, side: "client" | "staff") {
  const sql = await getSql();
  const lastRead = side === "client" ? ticket.client_last_read_at : ticket.staff_last_read_at;
  const rows = await sql<{ n: number | string }>`
    select count(*) as n
    from support_messages m
    where m.ticket_id = ${ticket.id}
      and (${lastRead}::timestamptz is null or m.created_at > ${lastRead}::timestamptz)
      and (
        (${side} = 'client' and coalesce(m.author_role, 'client') <> 'client')
        or (${side} = 'staff' and coalesce(m.author_role, 'client') = 'client')
      )
  `;
  return Number(rows[0]?.n ?? 0);
}

function mapTicket(ticket: TicketRow, unread: number): SupportTicketView {
  return {
    id: ticket.id,
    subject: ticket.subject,
    status: ticket.status,
    client_id: ticket.client_id,
    client_name: ticket.client_name ?? null,
    created_at: stamp(ticket.created_at),
    updated_at: stamp(ticket.updated_at ?? ticket.created_at),
    unread,
  };
}

export async function createSupportTicket(
  clientId: string,
  viewer: Viewer,
  subject: string,
  body: string,
  fileName?: string | null,
  fileData?: string | null,
) {
  if (viewer.role !== "client" || viewer.clientId !== clientId) throw new Error("Client support only.");
  const attachment = parseAttachment(fileName, fileData);
  const text = body.trim() || (attachment ? attachment.name : "");
  if (text.length < 1) throw new Error("Write a message.");
  const sql = await getSql();
  const id = crypto.randomUUID();
  const title = subject.trim() || chatSubjectFromBody(text);
  await sql.query(
    `insert into support_tickets (id, client_id, subject, status, client_last_read_at, updated_at) values ($1,$2,$3,'open', now(), now())`,
    [id, clientId, title],
  );
  await insertMessage({ ticketId: id, viewer, body: text, attachment });
  await notifyStaffOfClientMessage({ clientId, ticketId: id, subject: title });
  await emailClientTicketEvent({ clientId, ticketId: id, subject: title, event: "opened" });
  return { id };
}

export async function replySupportTicket(
  ticketId: string,
  viewer: Viewer,
  body: string,
  fileName?: string | null,
  fileData?: string | null,
) {
  const ticket = await loadTicket(ticketId);
  await assertTicketAccess(viewer, ticket);
  const attachment = parseAttachment(fileName, fileData);
  const text = body.trim() || (attachment ? attachment.name : "");
  if (text.length < 1) throw new Error("Write a reply.");
  const sql = await getSql();
  const fromClient = viewer.role === "client";
  const reopened = fromClient && clientWasReopened(ticket.status);
  await insertMessage({ ticketId, viewer, body: text, attachment });
  if (fromClient) {
    const next = nextTicketStatusAfterClientMessage(ticket.status);
    await sql.query(
      `update support_tickets set status = $2, closed_at = case when $2 = 'open' then null else closed_at end, client_last_read_at = now(), updated_at = now() where id = $1`,
      [ticketId, next],
    );
    await notifyStaffOfClientMessage({ clientId: ticket.client_id, ticketId, subject: ticket.subject });
    if (reopened) {
      await emailClientTicketEvent({
        clientId: ticket.client_id,
        ticketId,
        subject: ticket.subject,
        event: "opened",
      });
    }
  } else {
    await sql.query(`update support_tickets set staff_last_read_at = now(), updated_at = now() where id = $1`, [ticketId]);
  }
  return { ok: true, reopened };
}

export async function closeSupportTicket(ticketId: string, viewer: Viewer) {
  if (viewer.role === "client") throw new Error("Staff only.");
  const ticket = await loadTicket(ticketId);
  await assertTicketAccess(viewer, ticket);
  if (ticket.status === "closed") return { ok: true, alreadyClosed: true };
  const sql = await getSql();
  await sql.query(
    `update support_tickets set status = 'closed', closed_at = now(), staff_last_read_at = now(), updated_at = now() where id = $1`,
    [ticketId],
  );
  await emailClientTicketEvent({
    clientId: ticket.client_id,
    ticketId,
    subject: ticket.subject,
    event: "closed",
  });
  return { ok: true, alreadyClosed: false };
}

export async function listSupportTickets(viewer: Viewer): Promise<SupportTicketView[]> {
  const sql = await getSql();
  let rows: TicketRow[] = [];
  if (viewer.role === "client" && viewer.clientId) {
    rows = await sql<TicketRow>`
      select t.id, t.client_id, t.subject, t.status, t.created_at, t.updated_at, t.closed_at,
             t.client_last_read_at, t.staff_last_read_at, c.name as client_name, c.user_id as client_user_id
      from support_tickets t
      join clients c on c.id = t.client_id
      where t.client_id = ${viewer.clientId}
      order by t.updated_at desc, t.created_at desc
    `;
  } else if (viewer.role === "technician") {
    rows = await sql<TicketRow>`
      select t.id, t.client_id, t.subject, t.status, t.created_at, t.updated_at, t.closed_at,
             t.client_last_read_at, t.staff_last_read_at, c.name as client_name, c.user_id as client_user_id
      from support_tickets t
      join clients c on c.id = t.client_id
      order by t.updated_at desc, t.created_at desc
    `;
  } else if (viewer.role === "admin") {
    rows = await sql.query<TicketRow>(
      `
      select t.id, t.client_id, t.subject, t.status, t.created_at, t.updated_at, t.closed_at,
             t.client_last_read_at, t.staff_last_read_at, c.name as client_name, c.user_id as client_user_id
      from support_tickets t
      join clients c on c.id = t.client_id
      left join referrer_codes rc on rc.id = c.referrer_code_id
      where c.referred_by = $1 or rc.admin_user_id = $1
      order by t.updated_at desc, t.created_at desc
      `,
      [viewer.userId],
    );
  }
  const side = viewer.role === "client" ? "client" : "staff";
  const views: SupportTicketView[] = [];
  for (const row of rows) {
    views.push(mapTicket(row, await unreadForTicket(row, side)));
  }
  return views;
}

export async function listSupportTicketMessages(ticketId: string, viewer: Viewer, markRead = true) {
  const ticket = await loadTicket(ticketId);
  await assertTicketAccess(viewer, ticket);
  const sql = await getSql();
  const rows = await sql<MessageRow>`
    select id, ticket_id, author_id, author_name, author_role, body, created_at,
           attachment_name, attachment_mime, attachment_data
    from support_messages
    where ticket_id = ${ticketId}
    order by created_at
  `;
  if (markRead) await markTicketRead(ticketId, viewer);
  return rows.map((row) => {
    const fromSupport = isStaffRole(row.author_role) || row.author_id !== ticket.client_user_id;
    const authorLabel = clientVisibleAuthorLabel({
      viewerRole: viewer.role,
      viewerUserId: viewer.userId,
      authorId: row.author_id,
      authorName: row.author_name,
    });
    return {
      id: row.id,
      author_name: viewer.role === "client" ? authorLabel : row.author_name,
      author_label: authorLabel,
      body: row.body,
      created_at: stamp(row.created_at),
      from_support: fromSupport,
      attachment_name: row.attachment_name,
      attachment_url: row.attachment_data ? supportAttachmentPath(row.id) : null,
    } satisfies SupportMessageView;
  });
}

export async function supportUnreadCount(viewer: Viewer) {
  const tickets = await listSupportTickets(viewer);
  return tickets.reduce((sum, ticket) => sum + ticket.unread, 0);
}

export async function loadAuthorizedSupportAttachment(viewer: Viewer, messageId: string) {
  const sql = await getSql();
  const rows = await sql<{
    id: string;
    ticket_id: string;
    attachment_name: string | null;
    attachment_mime: string | null;
    attachment_data: string | null;
    client_id: string;
  }>`
    select m.id, m.ticket_id, m.attachment_name, m.attachment_mime, m.attachment_data, t.client_id
    from support_messages m
    join support_tickets t on t.id = m.ticket_id
    where m.id = ${messageId}
  `;
  const row = rows[0];
  if (!row?.attachment_data) throw new Error("Unknown attachment.");
  await assertTicketAccess(viewer, { client_id: row.client_id });
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(row.attachment_data);
  if (!match) throw new Error("Unknown attachment.");
  const mime = row.attachment_mime || match[1] || "application/octet-stream";
  const payload = match[3] ?? "";
  const bytes = match[2] ? Buffer.from(payload, "base64") : Buffer.from(decodeURIComponent(payload), "utf8");
  return {
    fileName: row.attachment_name ?? "attachment",
    mime,
    bytes,
  };
}

export async function clientSupportChatState(viewer: Viewer) {
  if (viewer.role !== "client" || !viewer.clientId) throw new Error("Client support only.");
  const tickets = await listSupportTickets(viewer);
  const open = tickets.find((ticket) => ticket.status !== "closed") ?? tickets[0] ?? null;
  return {
    unread: tickets.reduce((sum, ticket) => sum + ticket.unread, 0),
    tickets,
    activeId: open?.id ?? null,
  };
}

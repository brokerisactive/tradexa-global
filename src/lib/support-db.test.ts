import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import type { Sql } from "./db.ts";
import { staffCanSeeSupportTicket, supportStaffRecipientIds, unreadSupportCount } from "./support-chat.ts";

function toSql(pg: PGlite): Sql {
  const sql = (async <T = Record<string, unknown>>(strings: TemplateStringsArray, ...values: unknown[]): Promise<T[]> => {
    let text = strings[0] ?? "";
    for (let i = 0; i < values.length; i += 1) text += `$${i + 1}${strings[i + 1] ?? ""}`;
    const result = await pg.query<T>(text, values);
    return result.rows;
  }) as unknown as Sql;
  sql.query = async <T = Record<string, unknown>>(text: string, params: unknown[] = []) => {
    const result = await pg.query<T>(text, params);
    return result.rows;
  };
  return sql;
}

async function openTestDb() {
  const pg = new PGlite();
  await pg.waitReady;
  const dir = join(dirname(fileURLToPath(import.meta.url)), "../../migrations");
  const files = (await readdir(dir)).filter((name) => name.endsWith(".sql")).sort();
  for (const name of files) {
    await pg.exec(await readFile(join(dir, name), "utf8"));
  }
  return { pg, sql: toSql(pg) };
}

describe("support chat schema, routing, and unread", () => {
  it("adds read receipts and attachment columns", async () => {
    const { sql } = await openTestDb();
    const ticketCols = await sql<{ column_name: string }>`
      select column_name from information_schema.columns
      where table_name = 'support_tickets'
    `;
    const messageCols = await sql<{ column_name: string }>`
      select column_name from information_schema.columns
      where table_name = 'support_messages'
    `;
    const tickets = ticketCols.map((row) => row.column_name);
    const messages = messageCols.map((row) => row.column_name);
    assert.ok(tickets.includes("client_last_read_at"));
    assert.ok(tickets.includes("staff_last_read_at"));
    assert.ok(tickets.includes("closed_at"));
    assert.ok(messages.includes("author_role"));
    assert.ok(messages.includes("attachment_data"));
  });

  it("scopes admin ticket lists to referred clients and leaves every ticket visible to the technician", async () => {
    const { sql } = await openTestDb();
    await sql.query(`insert into staff (user_id, role, name, email) values ('admin-1','admin','Ada Admin','ada.admin@example.com')`);
    await sql.query(`insert into staff (user_id, role, name, email) values ('admin-2','admin','Ben Admin','ben.admin@example.com')`);
    await sql.query(`insert into staff (user_id, role, name, email) values ('tech-1','technician','TwinkleTechnician','tech@example.com')`);
    await sql.query(`insert into referrer_codes (id, admin_user_id, code) values ('rc1','admin-1','CODE1')`);
    await sql.query(`insert into referrer_codes (id, admin_user_id, code) values ('rc2','admin-2','CODE2')`);
    await sql.query(
      `insert into clients (id, code, name, status, cash, user_id, email, referred_by, referrer_code_id)
       values ('c1','NL-1','Chioma Client','active',0,'u1','chioma@example.com','admin-1','rc1')`,
    );
    await sql.query(
      `insert into clients (id, code, name, status, cash, user_id, email, referred_by, referrer_code_id)
       values ('c2','NL-2','Dayo Client','active',0,'u2','dayo@example.com','admin-2','rc2')`,
    );
    await sql.query(`insert into support_tickets (id, client_id, subject) values ('t1','c1','Wallet')`);
    await sql.query(`insert into support_tickets (id, client_id, subject) values ('t2','c2','Deposit')`);

    const adminTickets = await sql.query<{ id: string }>(
      `
      select t.id
      from support_tickets t
      join clients c on c.id = t.client_id
      left join referrer_codes rc on rc.id = c.referrer_code_id
      where c.referred_by = $1 or rc.admin_user_id = $1
      `,
      ["admin-1"],
    );
    const techTickets = await sql<{ id: string }>`select id from support_tickets order by id`;
    assert.deepEqual(
      adminTickets.map((row) => row.id),
      ["t1"],
    );
    assert.deepEqual(
      techTickets.map((row) => row.id),
      ["t1", "t2"],
    );
    assert.equal(
      staffCanSeeSupportTicket({
        role: "admin",
        staffUserId: "admin-1",
        clientAdminUserId: "admin-2",
        referredBy: "admin-2",
      }),
      false,
    );
    assert.deepEqual(
      supportStaffRecipientIds({
        linkedAdminUserId: "admin-1",
        linkedAdminRole: "admin",
        technicianUserIds: ["tech-1"],
      }),
      ["admin-1", "tech-1"],
    );
  });

  it("counts unread replies per side and reopens a closed ticket", async () => {
    const { sql } = await openTestDb();
    await sql.query(
      `insert into clients (id, code, name, status, cash, user_id, email) values ('c1','NL-1','Chioma Client','active',0,'u1','chioma@example.com')`,
    );
    await sql.query(`insert into support_tickets (id, client_id, subject, status) values ('t1','c1','Wallet','open')`);
    await sql.query(
      `insert into support_messages (id, ticket_id, author_id, author_name, author_role, body, created_at)
       values ('m1','t1','u1','Chioma Client','client','Hello','2027-01-02T10:00:00Z')`,
    );
    await sql.query(
      `insert into support_messages (id, ticket_id, author_id, author_name, author_role, body, created_at)
       values ('m2','t1','admin-1','Ada Admin','admin','We can help','2027-01-02T10:05:00Z')`,
    );
    const rows = await sql<{ author_id: string; author_role: string; created_at: string }>`
      select author_id, author_role, created_at from support_messages where ticket_id = 't1' order by created_at
    `;
    const mapped = rows.map((row) => ({
      authorId: row.author_id,
      createdAt: row.created_at,
      fromClient: row.author_role === "client",
    }));
    assert.equal(unreadSupportCount(mapped, null, "client"), 1);
    assert.equal(unreadSupportCount(mapped, null, "staff"), 1);

    await sql.query(`update support_tickets set client_last_read_at = '2027-01-02T10:05:00Z' where id = 't1'`);
    await sql.query(`update support_tickets set staff_last_read_at = '2027-01-02T10:00:00Z' where id = 't1'`);
    const reads = await sql<{ client_last_read_at: string; staff_last_read_at: string }>`
      select client_last_read_at, staff_last_read_at from support_tickets where id = 't1'
    `;
    assert.equal(unreadSupportCount(mapped, reads[0]?.client_last_read_at ?? null, "client"), 0);
    assert.equal(unreadSupportCount(mapped, reads[0]?.staff_last_read_at ?? null, "staff"), 0);

    await sql.query(`update support_tickets set status = 'closed', closed_at = now() where id = 't1'`);
    await sql.query(`update support_tickets set status = 'open', closed_at = null where id = 't1' and status = 'closed'`);
    const status = await sql<{ status: string }>`select status from support_tickets where id = 't1'`;
    assert.equal(status[0]?.status, "open");
  });
});

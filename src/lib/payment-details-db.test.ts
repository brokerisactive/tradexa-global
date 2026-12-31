import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import type { Sql } from "./db.ts";
import { staffCanAccessClient, startWindowOnDetailsAttached } from "./deposit-flow.ts";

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

async function seedClients(sql: Sql) {
  await sql.query(`insert into "user" (id, name, email, "emailVerified") values ('admin-1','Admin One','a1@example.com', true)`);
  await sql.query(`insert into "user" (id, name, email, "emailVerified") values ('admin-2','Admin Two','a2@example.com', true)`);
  await sql.query(`insert into staff (user_id, role, name, email, referrer_code) values ('admin-1','admin','Admin One','a1@example.com','CODE1')`);
  await sql.query(`insert into staff (user_id, role, name, email, referrer_code) values ('admin-2','admin','Admin Two','a2@example.com','CODE2')`);
  await sql.query(`insert into referrer_codes (id, admin_user_id, code) values ('rc1','admin-1','CODE1')`);
  await sql.query(`insert into referrer_codes (id, admin_user_id, code) values ('rc2','admin-2','CODE2')`);
  await sql.query(
    `insert into clients (id, code, name, status, cash, user_id, email, referred_by, referrer_code_id) values ('c1','NL-1','One','active',0,'u1','one@example.com','admin-1','rc1')`,
  );
  await sql.query(
    `insert into clients (id, code, name, status, cash, user_id, email, referred_by, referrer_code_id) values ('c2','NL-2','Two','active',0,'u2','two@example.com','admin-2','rc2')`,
  );
}

describe("per-client per-currency payment details", () => {
  it("stores one independent record per Client and currency", async () => {
    const { sql } = await openTestDb();
    await seedClients(sql);
    await sql.query(
      `insert into client_payment_details (id, client_id, currency, label, details, bank_name, account_name, account_number, set_by_user_id)
       values ('p1','c1','USD','USD Bank','USD details','USD Bank','One','111','admin-1')`,
    );
    await sql.query(
      `insert into client_payment_details (id, client_id, currency, label, details, bank_name, account_name, account_number, set_by_user_id)
       values ('p2','c1','EUR','EUR Bank','EUR details','EUR Bank','One','222','admin-1')`,
    );
    await sql.query(
      `insert into client_payment_details (id, client_id, currency, label, details, bank_name, account_name, account_number, set_by_user_id)
       values ('p3','c2','USD','Other Bank','Other details','Other Bank','Two','333','admin-2')`,
    );

    const c1usd = await sql<{ account_number: string }>`
      select account_number from client_payment_details where client_id = 'c1' and currency = 'USD'
    `;
    const c1eur = await sql<{ account_number: string }>`
      select account_number from client_payment_details where client_id = 'c1' and currency = 'EUR'
    `;
    const c2usd = await sql<{ account_number: string }>`
      select account_number from client_payment_details where client_id = 'c2' and currency = 'USD'
    `;
    assert.equal(c1usd[0]?.account_number, "111");
    assert.equal(c1eur[0]?.account_number, "222");
    assert.equal(c2usd[0]?.account_number, "333");

    await assert.rejects(
      () =>
        sql.query(
          `insert into client_payment_details (id, client_id, currency, label, details, set_by_user_id)
           values ('p4','c1','USD','Dup','Dup','admin-1')`,
        ),
      /unique|duplicate/i,
    );
  });

  it("attaches saved currency details to pending requests and snapshots the visible hours", async () => {
    const { sql } = await openTestDb();
    await seedClients(sql);
    await sql.query(
      `insert into deposit_requests (id, ref, client_id, currency, amount, status) values ('d-usd','TX-USD','c1','USD',50,'awaiting_payment_details')`,
    );
    await sql.query(
      `insert into deposit_requests (id, ref, client_id, currency, amount, status) values ('d-eur','TX-EUR','c1','EUR',40,'awaiting_payment_details')`,
    );
    await sql.query(
      `insert into client_payment_details (id, client_id, currency, label, details, bank_name, account_name, account_number, set_by_user_id)
       values ('p1','c1','USD','USD Bank','Bank name: USD Bank','USD Bank','One','111','admin-1')`,
    );

    const now = new Date("2026-12-31T16:00:00.000Z");
    const window = startWindowOnDetailsAttached(now, 6);
    await sql.query(
      `
      update deposit_requests
      set payment_label = $2, payment_details = $3, status = 'awaiting_payment',
          payment_window_started_at = $4::timestamptz, expires_at = $5::timestamptz,
          payment_window_hours = $6
      where client_id = $1 and currency = 'USD' and status = 'awaiting_payment_details'
      `,
      ["c1", "USD Bank", "Bank name: USD Bank", window.paymentWindowStartedAt.toISOString(), window.expiresAt.toISOString(), window.hours],
    );

    const usd = await sql<{ status: string; payment_details: string; expires_at: string | Date; payment_window_hours: number | string }>`
      select status, payment_details, expires_at, payment_window_hours from deposit_requests where id = 'd-usd'
    `;
    const eur = await sql<{ status: string; payment_details: string | null; expires_at: string | Date | null }>`
      select status, payment_details, expires_at from deposit_requests where id = 'd-eur'
    `;
    assert.equal(usd[0]?.status, "awaiting_payment");
    assert.equal(usd[0]?.payment_details, "Bank name: USD Bank");
    assert.equal(Number(usd[0]?.payment_window_hours), 6);
    assert.equal(new Date(usd[0]!.expires_at).toISOString(), "2026-12-31T22:00:00.000Z");
    assert.equal(eur[0]?.status, "awaiting_payment_details");
    assert.equal(eur[0]?.payment_details, null);
    assert.equal(eur[0]?.expires_at, null);
  });

  it("lets an Admin overwrite TwinkleTechnician details and re-attach them to open unpaid requests", async () => {
    const { sql } = await openTestDb();
    await seedClients(sql);
    await sql.query(
      `insert into "user" (id, name, email, "emailVerified") values ('tech-1','Twinkle Technician','tech@example.com', true)`,
    );
    await sql.query(
      `insert into staff (user_id, role, name, email) values ('tech-1','technician','Twinkle Technician','tech@example.com')`,
    );
    await sql.query(
      `insert into client_payment_details (id, client_id, currency, label, details, bank_name, account_name, account_number, set_by_user_id, set_by_role, visible_hours)
       values ('p-eur','c1','EUR','Tech Bank','Tech details','Tech Bank','One','999','tech-1','technician',1)`,
    );
    await sql.query(
      `insert into deposit_requests (
         id, ref, client_id, currency, amount, status, payment_label, payment_details,
         payment_window_hours, payment_details_set_by_role, payment_details_set_by_user_id, payment_details_set_by_name
       ) values (
         'd-eur','TX-EUR','c1','EUR',40,'awaiting_payment','Tech Bank','Tech details',
         1,'technician','tech-1','Twinkle Technician'
       )`,
    );

    await sql.query(
      `update client_payment_details
       set bank_name = 'Admin Bank', account_number = '111', label = 'Admin Bank', details = 'Admin details',
           set_by_user_id = 'admin-1', set_by_role = 'admin', visible_hours = 4, updated_at = now()
       where client_id = 'c1' and currency = 'EUR'`,
    );
    const now = new Date("2026-12-31T16:00:00.000Z");
    const window = startWindowOnDetailsAttached(now, 4);
    await sql.query(
      `
      update deposit_requests
      set payment_label = $2, payment_details = $3, status = 'awaiting_payment',
          payment_window_started_at = $4::timestamptz, expires_at = $5::timestamptz,
          payment_window_hours = $6, payment_details_set_by_role = 'admin',
          payment_details_set_by_user_id = 'admin-1', payment_details_set_by_name = 'Admin One'
      where client_id = $1 and currency = 'EUR'
        and status in ('awaiting_payment_details', 'awaiting_payment', 'pending')
        and proof_data is null
      `,
      ["c1", "Admin Bank", "Admin details", window.paymentWindowStartedAt.toISOString(), window.expiresAt.toISOString(), window.hours],
    );

    const details = await sql<{ bank_name: string; set_by_role: string; visible_hours: number | string }>`
      select bank_name, set_by_role, visible_hours from client_payment_details where client_id = 'c1' and currency = 'EUR'
    `;
    const deposit = await sql<{
      payment_details: string;
      payment_details_set_by_role: string;
      payment_window_hours: number | string;
      expires_at: string | Date;
    }>`
      select payment_details, payment_details_set_by_role, payment_window_hours, expires_at
      from deposit_requests where id = 'd-eur'
    `;
    assert.equal(details[0]?.bank_name, "Admin Bank");
    assert.equal(details[0]?.set_by_role, "admin");
    assert.equal(Number(details[0]?.visible_hours), 4);
    assert.equal(deposit[0]?.payment_details, "Admin details");
    assert.equal(deposit[0]?.payment_details_set_by_role, "admin");
    assert.equal(Number(deposit[0]?.payment_window_hours), 4);
    assert.equal(new Date(deposit[0]!.expires_at).toISOString(), "2026-12-31T20:00:00.000Z");
  });

  it("lets an Admin manage only their referred Clients and TwinkleTechnician manage all", () => {
    assert.equal(
      staffCanAccessClient({
        role: "admin",
        staffUserId: "admin-1",
        clientAdminUserId: "admin-1",
        referredBy: "admin-1",
      }),
      true,
    );
    assert.equal(
      staffCanAccessClient({
        role: "admin",
        staffUserId: "admin-1",
        clientAdminUserId: "admin-2",
        referredBy: "admin-2",
      }),
      false,
    );
    assert.equal(
      staffCanAccessClient({
        role: "technician",
        staffUserId: "tech-1",
        clientAdminUserId: "admin-2",
        referredBy: "admin-2",
      }),
      true,
    );
    assert.equal(
      staffCanAccessClient({
        role: "client",
        staffUserId: "u1",
        clientAdminUserId: "admin-1",
        referredBy: "admin-1",
      }),
      false,
    );
  });
});

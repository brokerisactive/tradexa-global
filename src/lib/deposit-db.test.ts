import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import type { Sql } from "./db.ts";
import { staffCanAccessClient } from "./deposit-flow.ts";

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

describe("deposit schema and server rules", () => {
  it("seeds Bank transfer and Agent / Cash and stores the payment window columns", async () => {
    const { sql } = await openTestDb();
    const methods = await sql<{ name: string }>`select name from payment_methods order by sort_order`;
    assert.deepEqual(
      methods.map((row) => row.name),
      ["Bank transfer", "Agent / Cash"],
    );
    await sql.query(
      `insert into clients (id, code, name, status, cash, user_id, email) values ('c1','NL-1','Ada Client','active',0,'u1','ada@example.com')`,
    );
    await sql.query(
      `
      insert into deposit_requests (
        id, ref, client_id, currency, amount, status, payment_method_id, payment_method_name,
        payment_window_started_at, expires_at
      ) values (
        'd1','TX-1','c1','USD',100,'awaiting_payment','pm-bank-transfer','Bank transfer',
        '2026-12-31T12:00:00Z','2026-12-31T14:00:00Z'
      )
      `,
    );
    const row = await sql<{ payment_window_started_at: string; expires_at: string }>`
      select payment_window_started_at, expires_at from deposit_requests where id = 'd1'
    `;
    assert.ok(row[0]?.payment_window_started_at);
    assert.ok(row[0]?.expires_at);
  });

  it("expires an unpaid request after expires_at and rejects a later receipt write", async () => {
    const { sql } = await openTestDb();
    await sql.query(
      `insert into clients (id, code, name, status, cash) values ('c1','NL-1','Ada Client','active',0)`,
    );
    await sql.query(
      `
      insert into deposit_requests (id, ref, client_id, currency, amount, status, expires_at)
      values ('d1','TX-1','c1','USD',50,'awaiting_payment','2026-12-31T14:00:00Z')
      `,
    );
    await sql.query(
      `
      update deposit_requests
      set status = 'expired'
      where status = 'awaiting_payment'
        and expires_at <= '2026-12-31T14:00:01Z'::timestamptz
        and proof_data is null
      `,
    );
    const expired = await sql<{ status: string }>`select status from deposit_requests where id = 'd1'`;
    assert.equal(expired[0]?.status, "expired");
    const uploaded = await sql.query<{ id: string }>(
      `
      update deposit_requests
      set proof_name = 'receipt.pdf', proof_data = 'data:application/pdf;base64,AA==', status = 'receipt_uploaded'
      where id = 'd1' and status = 'awaiting_payment' and expires_at > '2026-12-31T14:00:01Z'::timestamptz
      returning id
      `,
    );
    assert.equal(uploaded.length, 0);
  });

  it("scopes Admin deposit lists to Clients who used that Admin referrer code", async () => {
    const { sql } = await openTestDb();
    await sql.query(`insert into "user" (id, name, email, "emailVerified") values ('admin-1','Admin One','a1@example.com', true)`);
    await sql.query(`insert into "user" (id, name, email, "emailVerified") values ('admin-2','Admin Two','a2@example.com', true)`);
    await sql.query(`insert into staff (user_id, role, name, email, referrer_code) values ('admin-1','admin','Admin One','a1@example.com','CODE1')`);
    await sql.query(`insert into staff (user_id, role, name, email, referrer_code) values ('admin-2','admin','Admin Two','a2@example.com','CODE2')`);
    await sql.query(`insert into referrer_codes (id, admin_user_id, code) values ('rc1','admin-1','CODE1')`);
    await sql.query(`insert into referrer_codes (id, admin_user_id, code) values ('rc2','admin-2','CODE2')`);
    await sql.query(
      `insert into clients (id, code, name, status, cash, referred_by, referrer_code_id) values ('c1','NL-1','One','active',0,'admin-1','rc1')`,
    );
    await sql.query(
      `insert into clients (id, code, name, status, cash, referred_by, referrer_code_id) values ('c2','NL-2','Two','active',0,'admin-2','rc2')`,
    );
    await sql.query(`insert into deposit_requests (id, ref, client_id, currency, amount, status) values ('d1','TX-1','c1','USD',10,'awaiting_payment_details')`);
    await sql.query(`insert into deposit_requests (id, ref, client_id, currency, amount, status) values ('d2','TX-2','c2','USD',20,'awaiting_payment_details')`);

    const adminRows = await sql.query<{ ref: string }>(
      `
      select d.ref
      from deposit_requests d
      join clients c on c.id = d.client_id
      left join referrer_codes rc on rc.id = c.referrer_code_id
      where c.referred_by = $1 or rc.admin_user_id = $1
      `,
      ["admin-1"],
    );
    assert.deepEqual(
      adminRows.map((row) => row.ref),
      ["TX-1"],
    );
    const techRows = await sql<{ ref: string }>`select ref from deposit_requests order by ref`;
    assert.deepEqual(
      techRows.map((row) => row.ref),
      ["TX-1", "TX-2"],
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
  });

  it("credits a confirmed deposit only once through the ledger idempotency key", async () => {
    const { sql } = await openTestDb();
    await sql.query(`insert into clients (id, code, name, status, cash) values ('c1','NL-1','Ada Client','active',0)`);
    await sql.query(
      `insert into wallet_balances (client_id, currency, available, locked) values ('c1','EUR',0,0)`,
    );
    await sql.query(
      `insert into deposit_requests (id, ref, client_id, currency, amount, status) values ('d1','TX-DEP','c1','EUR',75,'receipt_uploaded')`,
    );

    async function confirmOnce() {
      const claimed = await sql.query<{ id: string }>(
        `
        insert into transfer_intents (id, idempotency_key, client_id, kind, status, payload)
        values ($1,$2,'c1','deposit_credit','pending','{}')
        on conflict (idempotency_key) do nothing
        returning id
        `,
        [crypto.randomUUID(), "deposit-credit-TX-DEP"],
      );
      if (!claimed[0]) return "duplicate";
      await sql.query(`update deposit_requests set status = 'confirmed' where id = 'd1' and status = 'receipt_uploaded'`);
      await sql.query(
        `
        insert into ledger_entries (id, ref, client_id, category, currency, amount, status, idempotency_key)
        values ($1,'TX-DEP','c1','Deposit','EUR',75,'completed',$2)
        `,
        [crypto.randomUUID(), "deposit-credit-TX-DEP"],
      );
      await sql.query(`update wallet_balances set available = available + 75 where client_id = 'c1' and currency = 'EUR'`);
      return "credited";
    }

    assert.equal(await confirmOnce(), "credited");
    assert.equal(await confirmOnce(), "duplicate");
    const wallet = await sql<{ available: string | number }>`select available from wallet_balances where client_id = 'c1' and currency = 'EUR'`;
    assert.equal(Number(wallet[0]?.available), 75);
    const ledger = await sql<{ n: string | number }>`select count(*) as n from ledger_entries where idempotency_key = 'deposit-credit-TX-DEP'`;
    assert.equal(Number(ledger[0]?.n), 1);
  });
});

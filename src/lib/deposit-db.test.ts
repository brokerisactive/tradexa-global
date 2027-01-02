import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import type { Sql } from "./db.ts";
import { pickDuplicateDeposit, staffCanAccessClient } from "./deposit-flow.ts";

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
      `insert into wallet_balances (client_id, currency, available, locked) values ('c1','USD',10,0)`,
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
    const usd = await sql<{ available: string | number }>`select available from wallet_balances where client_id = 'c1' and currency = 'USD'`;
    assert.equal(Number(usd[0]?.available), 10);
    const ledger = await sql<{ n: string | number }>`select count(*) as n from ledger_entries where idempotency_key = 'deposit-credit-TX-DEP'`;
    assert.equal(Number(ledger[0]?.n), 1);
    const ledgerCurrency = await sql<{ currency: string }>`select currency from ledger_entries where idempotency_key = 'deposit-credit-TX-DEP'`;
    assert.equal(ledgerCurrency[0]?.currency, "EUR");
  });

  it("leaves the currency balance unchanged after rejection and refuses a later confirm", async () => {
    const { sql } = await openTestDb();
    await sql.query(`insert into clients (id, code, name, status, cash) values ('c1','NL-1','Ada Client','active',0)`);
    await sql.query(
      `insert into wallet_balances (client_id, currency, available, locked) values ('c1','EUR',50,0)`,
    );
    await sql.query(
      `insert into deposit_requests (id, ref, client_id, currency, amount, status) values ('d1','TX-REJ','c1','EUR',75,'receipt_uploaded')`,
    );

    const rejected = await sql.query<{ id: string }>(
      `
      update deposit_requests
      set status = 'rejected', decision_note = 'Unreadable receipt'
      where id = $1 and status in ('awaiting_payment_details', 'awaiting_payment', 'receipt_uploaded', 'pending')
      returning id
      `,
      ["d1"],
    );
    assert.equal(rejected[0]?.id, "d1");

    const wallet = await sql<{ available: string | number }>`select available from wallet_balances where client_id = 'c1' and currency = 'EUR'`;
    assert.equal(Number(wallet[0]?.available), 50);
    const ledger = await sql<{ n: string | number }>`select count(*) as n from ledger_entries where client_id = 'c1'`;
    assert.equal(Number(ledger[0]?.n), 0);

    const confirmed = await sql.query<{ id: string }>(
      `
      update deposit_requests
      set status = 'confirmed'
      where id = $1 and status in ('receipt_uploaded', 'awaiting_payment', 'pending')
      returning id
      `,
      ["d1"],
    );
    assert.equal(confirmed.length, 0);
    const status = await sql<{ status: string }>`select status from deposit_requests where id = 'd1'`;
    assert.equal(status[0]?.status, "rejected");
    const after = await sql<{ available: string | number }>`select available from wallet_balances where client_id = 'c1' and currency = 'EUR'`;
    assert.equal(Number(after[0]?.available), 50);
  });

  it("returns the existing open request instead of inserting an identical Client deposit", async () => {
    const { sql } = await openTestDb();
    await sql.query(`insert into clients (id, code, name, status, cash) values ('c1','NL-1','Ada Client','active',0)`);
    await sql.query(
      `
      insert into deposit_requests (id, ref, client_id, currency, amount, status, created_at, idempotency_key)
      values ('d1','TX-1','c1','USD',100,'awaiting_payment_details','2026-12-31T11:00:00Z','key-1')
      `,
    );

    const rows = await sql.query<{
      id: string;
      currency: string;
      amount: string | number;
      status: string;
      created_at: string;
    }>(
      `
      select id, currency, amount, status, created_at
      from deposit_requests
      where client_id = $1
        and currency = $2
        and amount = $3
        and (
          created_at >= $4::timestamptz
          or status in ('awaiting_payment_details', 'awaiting_payment', 'pending')
        )
      order by created_at desc
      `,
      ["c1", "USD", 100, "2026-12-31T12:00:00Z"],
    );
    const duplicate = pickDuplicateDeposit(rows, {
      currency: "USD",
      amount: 100,
      now: new Date("2026-12-31T12:02:00.000Z"),
    });
    assert.equal(duplicate?.id, "d1");

    const changedAmount = pickDuplicateDeposit(rows, {
      currency: "USD",
      amount: 150,
      now: new Date("2026-12-31T12:02:00.000Z"),
    });
    assert.equal(changedAmount, null);

    await assert.rejects(
      () =>
        sql.query(
          `
          insert into deposit_requests (id, ref, client_id, currency, amount, status, idempotency_key)
          values ('d2','TX-2','c1','USD',100,'awaiting_payment_details','key-1')
          `,
        ),
      /duplicate key|unique constraint/i,
    );

    const stored = await sql<{ n: string | number }>`select count(*) as n from deposit_requests where client_id = 'c1'`;
    assert.equal(Number(stored[0]?.n), 1);
  });

  it("lets a Client open only their own deposit and upload a receipt from that request", async () => {
    const { sql } = await openTestDb();
    await sql.query(`insert into clients (id, code, name, status, cash) values ('c1','NL-1','Ada Client','active',0)`);
    await sql.query(`insert into clients (id, code, name, status, cash) values ('c2','NL-2','Ben Client','active',0)`);
    await sql.query(
      `
      insert into deposit_requests (id, ref, client_id, currency, amount, status, expires_at)
      values ('d1','TX-OWN','c1','USD',100,'awaiting_payment','2026-12-31T14:00:00Z')
      `,
    );
    await sql.query(
      `
      insert into deposit_requests (id, ref, client_id, currency, amount, status, expires_at)
      values ('d2','TX-OTHER','c2','USD',80,'awaiting_payment','2026-12-31T14:00:00Z')
      `,
    );

    const own = await sql.query<{ id: string }>(
      `select id from deposit_requests where (id = $1 or ref = $1) and client_id = $2 limit 1`,
      ["TX-OWN", "c1"],
    );
    const other = await sql.query<{ id: string }>(
      `select id from deposit_requests where (id = $1 or ref = $1) and client_id = $2 limit 1`,
      ["TX-OTHER", "c1"],
    );
    assert.equal(own[0]?.id, "d1");
    assert.equal(other[0], undefined);

    const uploaded = await sql.query<{ id: string }>(
      `
      update deposit_requests
      set proof_name = 'receipt.png', proof_data = 'data:image/png;base64,AA==', receipt_uploaded_at = '2026-12-31T13:00:00Z', status = 'receipt_uploaded'
      where id = $1 and client_id = $2 and status in ('awaiting_payment', 'pending', 'receipt_uploaded')
        and (expires_at is null or expires_at > '2026-12-31T13:00:00Z'::timestamptz)
      returning id
      `,
      ["d1", "c1"],
    );
    assert.equal(uploaded[0]?.id, "d1");

    const stolen = await sql.query<{ id: string }>(
      `
      update deposit_requests
      set proof_name = 'stolen.png', proof_data = 'data:image/png;base64,AA==', status = 'receipt_uploaded'
      where id = $1 and client_id = $2 and status in ('awaiting_payment', 'pending', 'receipt_uploaded')
      returning id
      `,
      ["d2", "c1"],
    );
    assert.equal(stolen.length, 0);

    const replaced = await sql.query<{ proof_name: string }>(
      `
      update deposit_requests
      set proof_name = 'receipt-2.png', proof_data = 'data:image/png;base64,BB==', receipt_uploaded_at = '2026-12-31T13:10:00Z'
      where id = $1 and client_id = $2 and status = 'receipt_uploaded'
        and expires_at > '2026-12-31T13:10:00Z'::timestamptz
      returning proof_name
      `,
      ["d1", "c1"],
    );
    assert.equal(replaced[0]?.proof_name, "receipt-2.png");
  });

  it("does not let a Client open or upload to an expired request with no receipt", async () => {
    const { sql } = await openTestDb();
    await sql.query(`insert into clients (id, code, name, status, cash) values ('c1','NL-1','Ada Client','active',0)`);
    await sql.query(
      `
      insert into deposit_requests (id, ref, client_id, currency, amount, status, expires_at)
      values ('d1','TX-EXP','c1','USD',40,'expired','2026-12-31T14:00:00Z')
      `,
    );
    const openable = await sql.query<{ id: string }>(
      `
      select id from deposit_requests
      where (id = $1 or ref = $1) and client_id = $2 and status <> 'expired'
      limit 1
      `,
      ["TX-EXP", "c1"],
    );
    assert.equal(openable[0], undefined);
    const uploaded = await sql.query<{ id: string }>(
      `
      update deposit_requests
      set proof_name = 'late.png', proof_data = 'data:image/png;base64,AA==', status = 'receipt_uploaded'
      where id = $1 and client_id = $2 and status in ('awaiting_payment', 'pending', 'receipt_uploaded')
        and (expires_at is null or expires_at > '2026-12-31T14:00:01Z'::timestamptz)
      returning id
      `,
      ["d1", "c1"],
    );
    assert.equal(uploaded.length, 0);
  });
});

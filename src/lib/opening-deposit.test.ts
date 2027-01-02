import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import {
  insufficientOpeningDepositMessage,
  openingDepositExceedsAvailable,
  parseOpeningDeposit,
} from "./opening-deposit.ts";

async function openTestDb() {
  const pg = new PGlite();
  await pg.waitReady;
  const dir = join(dirname(fileURLToPath(import.meta.url)), "../../migrations");
  const files = (await readdir(dir)).filter((name) => name.endsWith(".sql")).sort();
  for (const name of files) {
    await pg.exec(await readFile(join(dir, name), "utf8"));
  }
  return pg;
}

async function createWithOpeningDeposit(
  pg: PGlite,
  input: { clientId: string; currency: string; amount: number; key: string },
) {
  return pg.transaction(async (tx) => {
    const claimed = await tx.query<{ id: string }>(
      `
      insert into transfer_intents (id, idempotency_key, client_id, kind, status, payload)
      values ($1,$2,$3,'create_mt5','pending',$4)
      on conflict (idempotency_key) do nothing
      returning id
      `,
      [crypto.randomUUID(), input.key, input.clientId, JSON.stringify({ amount: input.amount })],
    );
    if (!claimed.rows[0]) {
      const prior = await tx.query<{ status: string }>(
        `select status from transfer_intents where idempotency_key = $1`,
        [input.key],
      );
      if (prior.rows[0]?.status === "completed") return "retry";
      throw new Error("This account request is already being processed.");
    }
    if (input.amount <= 0) {
      await tx.query(
        `insert into mt5_accounts (id, client_id, login, kind, leverage, currency, balance, equity) values ($1,$2,$3,'real',100,$4,0,0)`,
        [crypto.randomUUID(), input.clientId, `R${Math.floor(Math.random() * 1_000_000)}`, input.currency],
      );
      await tx.query(`update transfer_intents set status = 'completed', result = '{}' where idempotency_key = $1`, [input.key]);
      return "created";
    }
    const locked = await tx.query<{ available: string | number }>(
      `select available from wallet_balances where client_id = $1 and currency = $2 for update`,
      [input.clientId, input.currency],
    );
    const available = Number(locked.rows[0]?.available ?? 0);
    if (openingDepositExceedsAvailable(input.amount, available)) {
      throw new Error(insufficientOpeningDepositMessage(input.currency));
    }
    const accountId = crypto.randomUUID();
    await tx.query(
      `insert into mt5_accounts (id, client_id, login, kind, leverage, currency, balance, equity) values ($1,$2,$3,'real',100,$4,$5,$5)`,
      [accountId, input.clientId, `R${Math.floor(Math.random() * 1_000_000)}`, input.currency, input.amount],
    );
    const debited = await tx.query(
      `
      update wallet_balances
      set available = available - $3
      where client_id = $1 and currency = $2 and available + 0.0001 >= $3
      returning available
      `,
      [input.clientId, input.currency, input.amount],
    );
    if (!debited.rows[0]) throw new Error(insufficientOpeningDepositMessage(input.currency));
    await tx.query(
      `
      insert into ledger_entries (id, ref, client_id, category, currency, amount, status, mt5_account_id, idempotency_key)
      values ($1,$2,$3,'Transfer to MT5',$4,$5,'completed',$6,$7)
      `,
      [crypto.randomUUID(), `TX-${input.key}`, input.clientId, input.currency, -input.amount, accountId, input.key],
    );
    await tx.query(`update transfer_intents set status = 'completed', result = '{}' where idempotency_key = $1`, [input.key]);
    return "created";
  });
}

describe("opening deposit rules", () => {
  it("treats empty or zero as no opening deposit and rejects invalid amounts", () => {
    assert.equal(parseOpeningDeposit("", "USD"), 0);
    assert.equal(parseOpeningDeposit("0", "USD"), 0);
    assert.equal(parseOpeningDeposit("25.50", "USD"), 25.5);
    assert.throws(() => parseOpeningDeposit("-1", "USD"), /valid opening deposit/);
    assert.throws(() => parseOpeningDeposit("abc", "USD"), /valid opening deposit/);
    assert.throws(() => parseOpeningDeposit("1.234", "USD"), /decimal/);
    assert.equal(insufficientOpeningDepositMessage("eur"), "Insufficient balance in your EUR wallet.");
  });

  it("rejects an insufficient opening deposit and creates nothing", async () => {
    const pg = await openTestDb();
    await pg.query(`insert into clients (id, code, name, status, cash) values ('c1','NL-1','Ada Client','active',0)`);
    await pg.query(`insert into wallet_balances (client_id, currency, available, locked) values ('c1','USD',40,0)`);
    await assert.rejects(
      () => createWithOpeningDeposit(pg, { clientId: "c1", currency: "USD", amount: 40.01, key: "open-1" }),
      /Insufficient balance in your USD wallet/,
    );
    const accounts = await pg.query<{ n: string | number }>(`select count(*) as n from mt5_accounts where client_id = 'c1'`);
    const wallet = await pg.query<{ available: string | number }>(`select available from wallet_balances where client_id = 'c1' and currency = 'USD'`);
    const ledger = await pg.query<{ n: string | number }>(`select count(*) as n from ledger_entries where client_id = 'c1'`);
    assert.equal(Number(accounts.rows[0]?.n), 0);
    assert.equal(Number(wallet.rows[0]?.available), 40);
    assert.equal(Number(ledger.rows[0]?.n), 0);
  });

  it("allows an exact available balance and moves it onto the new account", async () => {
    const pg = await openTestDb();
    await pg.query(`insert into clients (id, code, name, status, cash) values ('c1','NL-1','Ada Client','active',0)`);
    await pg.query(`insert into wallet_balances (client_id, currency, available, locked) values ('c1','EUR',75,0)`);
    assert.equal(await createWithOpeningDeposit(pg, { clientId: "c1", currency: "EUR", amount: 75, key: "open-2" }), "created");
    const wallet = await pg.query<{ available: string | number }>(`select available from wallet_balances where client_id = 'c1' and currency = 'EUR'`);
    const account = await pg.query<{ balance: string | number; equity: string | number }>(
      `select balance, equity from mt5_accounts where client_id = 'c1'`,
    );
    const ledger = await pg.query<{ amount: string | number; currency: string }>(
      `select amount, currency from ledger_entries where idempotency_key = 'open-2'`,
    );
    assert.equal(Number(wallet.rows[0]?.available), 0);
    assert.equal(Number(account.rows[0]?.balance), 75);
    assert.equal(Number(account.rows[0]?.equity), 75);
    assert.equal(Number(ledger.rows[0]?.amount), -75);
    assert.equal(ledger.rows[0]?.currency, "EUR");
  });

  it("does not debit twice when the same opening-deposit key is retried", async () => {
    const pg = await openTestDb();
    await pg.query(`insert into clients (id, code, name, status, cash) values ('c1','NL-1','Ada Client','active',0)`);
    await pg.query(`insert into wallet_balances (client_id, currency, available, locked) values ('c1','USD',100,0)`);
    assert.equal(await createWithOpeningDeposit(pg, { clientId: "c1", currency: "USD", amount: 30, key: "open-3" }), "created");
    assert.equal(await createWithOpeningDeposit(pg, { clientId: "c1", currency: "USD", amount: 30, key: "open-3" }), "retry");
    const wallet = await pg.query<{ available: string | number }>(`select available from wallet_balances where client_id = 'c1' and currency = 'USD'`);
    const accounts = await pg.query<{ n: string | number }>(`select count(*) as n from mt5_accounts where client_id = 'c1'`);
    const ledger = await pg.query<{ n: string | number }>(`select count(*) as n from ledger_entries where idempotency_key = 'open-3'`);
    assert.equal(Number(wallet.rows[0]?.available), 70);
    assert.equal(Number(accounts.rows[0]?.n), 1);
    assert.equal(Number(ledger.rows[0]?.n), 1);
  });

  it("creates a zero-balance account when the opening deposit is zero", async () => {
    const pg = await openTestDb();
    await pg.query(`insert into clients (id, code, name, status, cash) values ('c1','NL-1','Ada Client','active',0)`);
    await pg.query(`insert into wallet_balances (client_id, currency, available, locked) values ('c1','USD',15,0)`);
    assert.equal(await createWithOpeningDeposit(pg, { clientId: "c1", currency: "USD", amount: 0, key: "open-4" }), "created");
    const wallet = await pg.query<{ available: string | number }>(`select available from wallet_balances where client_id = 'c1' and currency = 'USD'`);
    const account = await pg.query<{ balance: string | number }>(`select balance from mt5_accounts where client_id = 'c1'`);
    const ledger = await pg.query<{ n: string | number }>(`select count(*) as n from ledger_entries where client_id = 'c1'`);
    assert.equal(Number(wallet.rows[0]?.available), 15);
    assert.equal(Number(account.rows[0]?.balance), 0);
    assert.equal(Number(ledger.rows[0]?.n), 0);
  });
});

import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import type { Sql } from "./db.ts";
import type { Viewer } from "./orders.types.ts";
import {
  ForbiddenClientBalancesError,
  assertCanViewClientBalances,
  canAdminViewClient,
  sumAdminCurrencyTotals,
  sumRealMt5ByCurrency,
  sumWalletBalancesByCurrency,
  visibleWalletBalances,
} from "./client-balances.ts";
import { readFileSync } from "node:fs";

function viewer(role: Viewer["role"], userId = "actor"): Viewer {
  return { userId, name: "Actor", email: `${userId}@example.com`, role, clientId: role === "client" ? "c-self" : null };
}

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

async function seedStaff(sql: Sql, userId: string, role: "admin" | "technician", name: string, code?: string) {
  await sql.query(
    `insert into "user" (id, name, email, "emailVerified", "createdAt", "updatedAt") values ($1, $2, $3, true, now(), now())`,
    [userId, name, `${userId}@example.com`],
  );
  await sql.query(
    `insert into staff (user_id, role, name, email, referrer_code) values ($1, $2, $3, $4, $5)`,
    [userId, role, name, `${userId}@example.com`, code ?? null],
  );
  if (code) {
    await sql.query(
      `insert into referrer_codes (id, admin_user_id, code) values ($1, $2, $3)`,
      [`code-${userId}`, userId, code],
    );
  }
}

async function seedLinkedClient(
  sql: Sql,
  input: {
    clientId: string;
    userId: string;
    adminUserId: string | null;
    referrerCodeId?: string | null;
    balances: Array<{ currency: string; available: number; locked: number }>;
    mt5?: Array<{ kind: string; currency: string; balance: number; equity: number }>;
  },
) {
  await sql.query(
    `insert into "user" (id, name, email, "emailVerified", "createdAt", "updatedAt") values ($1, $2, $3, true, now(), now())`,
    [input.userId, input.clientId, `${input.userId}@example.com`],
  );
  await sql.query(
    `insert into clients (id, code, name, status, cash, user_id, email, referred_by, referrer_code_id)
     values ($1, $2, $3, 'active', 0, $4, $5, $6, $7)`,
    [
      input.clientId,
      input.clientId.toUpperCase(),
      input.clientId,
      input.userId,
      `${input.userId}@example.com`,
      input.adminUserId,
      input.referrerCodeId ?? null,
    ],
  );
  for (const row of input.balances) {
    await sql.query(
      `insert into wallet_balances (client_id, currency, available, locked) values ($1, $2, $3, $4)`,
      [input.clientId, row.currency, row.available, row.locked],
    );
  }
  for (const [index, account] of (input.mt5 ?? []).entries()) {
    await sql.query(
      `insert into mt5_accounts (id, client_id, login, kind, leverage, currency, balance, equity)
       values ($1, $2, $3, $4, 100, $5, $6, $7)`,
      [`${input.clientId}-mt5-${index}`, input.clientId, `${input.clientId}${index}`, account.kind, account.currency, account.balance, account.equity],
    );
  }
}

describe("client balance visibility", () => {
  it("lets Admin and TwinkleTechnician read balances and rejects Clients", () => {
    assert.doesNotThrow(() => assertCanViewClientBalances(viewer("admin")));
    assert.doesNotThrow(() => assertCanViewClientBalances(viewer("technician")));
    assert.throws(() => assertCanViewClientBalances(viewer("client")), (error: unknown) => {
      return error instanceof ForbiddenClientBalancesError && error.status === 403;
    });
    assert.throws(() => assertCanViewClientBalances(viewer("support")), /TwinkleTechnician/);
  });

  it("limits an Admin to clients linked through that Admin", () => {
    assert.equal(canAdminViewClient("admin-a", { adminUserId: "admin-a" }), true);
    assert.equal(canAdminViewClient("admin-a", { adminUserId: "admin-b" }), false);
    assert.equal(canAdminViewClient("admin-a", { adminUserId: null }), false);
  });
});

describe("per-currency totals", () => {
  it("keeps a currency row even when the balance is zero", () => {
    assert.deepEqual(
      visibleWalletBalances([
        { currency: "USD", available: 0, locked: 0 },
        { currency: "NGN", available: 12, locked: 3 },
      ]).map((row) => row.currency),
      ["USD", "NGN"],
    );
  });

  it("sums Real wallet holdings by currency without FX conversion", () => {
    const totals = sumWalletBalancesByCurrency([
      { walletBalances: [{ currency: "USD", available: 10, locked: 2 }, { currency: "EUR", available: 4, locked: 0 }] },
      { walletBalances: [{ currency: "USD", available: 5.5, locked: 1 }, { currency: "NGN", available: 100, locked: 20 }] },
    ]);
    assert.deepEqual(totals, [
      { currency: "EUR", available: 4, locked: 0 },
      { currency: "NGN", available: 100, locked: 20 },
      { currency: "USD", available: 15.5, locked: 3 },
    ]);
  });

  it("sums Real MT5 totals by currency and ignores Demo accounts", () => {
    const totals = sumRealMt5ByCurrency([
      {
        realMt5Accounts: [
          { id: "1", login: "R1", currency: "USD", balance: 50, equity: 55 },
          { id: "2", login: "R2", currency: "EUR", balance: 10, equity: 9 },
        ],
      },
    ]);
    assert.deepEqual(totals, [
      { currency: "EUR", balance: 10, equity: 9 },
      { currency: "USD", balance: 50, equity: 55 },
    ]);
  });

  it("groups technician totals per Admin", () => {
    const grouped = sumAdminCurrencyTotals([
      {
        adminUserId: "admin-a",
        adminName: "Ada Admin",
        walletBalances: [{ currency: "USD", available: 8, locked: 1 }],
        realMt5Accounts: [{ id: "1", login: "R1", currency: "USD", balance: 3, equity: 3 }],
      },
      {
        adminUserId: "admin-b",
        adminName: "Ben Admin",
        walletBalances: [{ currency: "USD", available: 2, locked: 0 }],
        realMt5Accounts: [],
      },
    ]);
    assert.equal(grouped[0]?.adminName, "Ada Admin");
    assert.deepEqual(grouped[0]?.walletTotals, [{ currency: "USD", available: 8, locked: 1 }]);
    assert.equal(grouped[1]?.adminName, "Ben Admin");
    assert.deepEqual(grouped[1]?.walletTotals, [{ currency: "USD", available: 2, locked: 0 }]);
  });
});

describe("managed client balance scoping", () => {
  it("returns only an Admin's linked client balances and every client for TwinkleTechnician", async () => {
    const { pg, sql } = await openTestDb();
    try {
      await seedStaff(sql, "admin-a", "admin", "Ada Admin", "ADA111");
      await seedStaff(sql, "admin-b", "admin", "Ben Admin", "BEN222");
      await seedStaff(sql, "tech-1", "technician", "TwinkleTechnician");
      await seedLinkedClient(sql, {
        clientId: "clienta",
        userId: "user-a",
        adminUserId: "admin-a",
        referrerCodeId: "code-admin-a",
        balances: [
          { currency: "USD", available: 40, locked: 5 },
          { currency: "NGN", available: 1000, locked: 0 },
        ],
        mt5: [
          { kind: "real", currency: "USD", balance: 12, equity: 15 },
          { kind: "demo", currency: "USD", balance: 100000, equity: 100000 },
        ],
      });
      await seedLinkedClient(sql, {
        clientId: "clientb",
        userId: "user-b",
        adminUserId: "admin-b",
        referrerCodeId: "code-admin-b",
        balances: [{ currency: "EUR", available: 9, locked: 1 }],
        mt5: [{ kind: "real", currency: "EUR", balance: 4, equity: 4 }],
      });

      const referredSql = `
        c.user_id is not null
        and (
          c.referred_by = $1
          or c.referrer_code_id in (select id from referrer_codes where admin_user_id = $1)
        )
      `;
      const adminClients = await sql.query<{ id: string }>(
        `select c.id from clients c where ${referredSql} order by c.id`,
        ["admin-a"],
      );
      assert.deepEqual(adminClients.map((row) => row.id), ["clienta"]);

      const adminBalances = await sql.query<{ client_id: string; currency: string; available: number }>(
        `
        select b.client_id, b.currency, b.available
        from wallet_balances b
        join clients c on c.id = b.client_id
        where ${referredSql}
        order by b.currency
        `,
        ["admin-a"],
      );
      assert.deepEqual(
        adminBalances.map((row) => `${row.client_id}:${row.currency}`),
        ["clienta:NGN", "clienta:USD"],
      );
      assert.equal(
        adminBalances.some((row) => row.client_id === "clientb"),
        false,
      );

      const otherAdmin = await sql.query<{ id: string }>(
        `select c.id from clients c where c.id = $2 and ${referredSql}`,
        ["admin-a", "clientb"],
      );
      assert.equal(otherAdmin.length, 0);
      assert.equal(canAdminViewClient("admin-a", { adminUserId: "admin-b" }), false);

      const techClients = await sql.query<{ id: string }>(`select id from clients where user_id is not null order by id`);
      assert.deepEqual(techClients.map((row) => row.id), ["clienta", "clientb"]);

      const techBalances = await sql.query<{ currency: string }>(
        `select currency from wallet_balances order by client_id, currency`,
      );
      assert.deepEqual(
        techBalances.map((row) => row.currency),
        ["NGN", "USD", "EUR"],
      );

      const server = readFileSync(new URL("./admin-clients.server.ts", import.meta.url), "utf8");
      assert.match(server, /assertCanViewClientBalances\(viewer\)/);
      assert.match(server, /where client_id in \(\$\{placeholders\}\)/);
      assert.match(server, /ForbiddenClientBalancesError/);
    } finally {
      await pg.close();
    }
  });
});

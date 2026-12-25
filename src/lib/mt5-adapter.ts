import { getSql } from "@/lib/db";

export type Mt5AccountRecord = {
  id: string;
  clientId: string;
  login: string;
  kind: "demo" | "real" | "standard";
  leverage: number;
  currency: string;
  balance: number;
  equity: number;
  status: string;
};

export interface Mt5Adapter {
  getAccount(accountId: string): Promise<Mt5AccountRecord | null>;
  credit(accountId: string, amount: number): Promise<Mt5AccountRecord>;
  debit(accountId: string, amount: number): Promise<Mt5AccountRecord>;
}

function num(value: unknown) {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function mapAccount(row: {
  id: string;
  client_id: string;
  login: string;
  kind: string;
  leverage: number | string;
  currency: string;
  balance: number | string;
  equity: number | string;
  status: string;
}): Mt5AccountRecord {
  return {
    id: row.id,
    clientId: row.client_id,
    login: row.login,
    kind: row.kind === "demo" || row.kind === "standard" ? row.kind : "real",
    leverage: num(row.leverage),
    currency: row.currency,
    balance: num(row.balance),
    equity: num(row.equity),
    status: row.status,
  };
}

/** Neon/PGLite MT5-style adapter. Swap this for a live Manager/WebAPI bridge later. */
export const neonMt5Adapter: Mt5Adapter = {
  async getAccount(accountId) {
    const sql = await getSql();
    const rows = await sql.query<{
      id: string;
      client_id: string;
      login: string;
      kind: string;
      leverage: number | string;
      currency: string;
      balance: number | string;
      equity: number | string;
      status: string;
    }>(`select id, client_id, login, kind, leverage, currency, balance, equity, status from mt5_accounts where id = $1`, [
      accountId,
    ]);
    return rows[0] ? mapAccount(rows[0]) : null;
  },

  async credit(accountId, amount) {
    const sql = await getSql();
    const rows = await sql.query<{
      id: string;
      client_id: string;
      login: string;
      kind: string;
      leverage: number | string;
      currency: string;
      balance: number | string;
      equity: number | string;
      status: string;
    }>(
      `
      update mt5_accounts
      set balance = balance + $2, equity = equity + $2
      where id = $1 and status = 'active'
      returning id, client_id, login, kind, leverage, currency, balance, equity, status
      `,
      [accountId, amount],
    );
    if (!rows[0]) throw new Error("MT5 account is unavailable.");
    return mapAccount(rows[0]);
  },

  async debit(accountId, amount) {
    const sql = await getSql();
    const rows = await sql.query<{
      id: string;
      client_id: string;
      login: string;
      kind: string;
      leverage: number | string;
      currency: string;
      balance: number | string;
      equity: number | string;
      status: string;
    }>(
      `
      update mt5_accounts
      set balance = balance - $2, equity = equity - $2
      where id = $1 and status = 'active' and balance + 0.0001 >= $2
      returning id, client_id, login, kind, leverage, currency, balance, equity, status
      `,
      [accountId, amount],
    );
    if (!rows[0]) throw new Error("MT5 account does not have enough free balance.");
    return mapAccount(rows[0]);
  },
};

export function getMt5Adapter(): Mt5Adapter {
  return neonMt5Adapter;
}

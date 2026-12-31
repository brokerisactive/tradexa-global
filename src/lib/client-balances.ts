import type { Viewer } from "./orders.types.ts";

export type WalletBalanceRow = {
  currency: string;
  available: number;
  locked: number;
};

export type RealMt5AccountBalance = {
  id: string;
  login: string;
  currency: string;
  balance: number;
  equity: number;
};

export type CurrencyWalletTotal = {
  currency: string;
  available: number;
  locked: number;
};

export type CurrencyMt5Total = {
  currency: string;
  balance: number;
  equity: number;
};

export type AdminCurrencyTotals = {
  adminUserId: string | null;
  adminName: string;
  clientCount: number;
  walletTotals: CurrencyWalletTotal[];
  mt5Totals: CurrencyMt5Total[];
};

export class ForbiddenClientBalancesError extends Error {
  readonly status = 403;
  constructor(message = "Admin or TwinkleTechnician only.") {
    super(message);
    this.name = "ForbiddenClientBalancesError";
  }
}

/** Clients and other non-desk roles cannot read managed wallet balances. */
export function assertCanViewClientBalances(viewer: Pick<Viewer, "role">): void {
  if (viewer.role !== "admin" && viewer.role !== "technician") {
    throw new ForbiddenClientBalancesError();
  }
}

export function canAdminViewClient(
  adminUserId: string,
  client: { adminUserId: string | null },
): boolean {
  return Boolean(client.adminUserId) && client.adminUserId === adminUserId;
}

/**
 * Keep a currency when a balance row exists or either amount is nonzero.
 * Zero rows still count: they are live wallet currencies for that client.
 */
export function visibleWalletBalances(rows: WalletBalanceRow[]): WalletBalanceRow[] {
  return rows.filter((row) => {
    const currency = row.currency.trim();
    if (!currency) return false;
    return true;
  });
}

export function isRealMt5Kind(kind: string | null | undefined): boolean {
  return kind !== "demo";
}

function addAmount(current: number, next: number): number {
  return Math.round((current + next) * 10000) / 10000;
}

/** Sum Real wallet available/locked amounts by currency. Never FX-converts. */
export function sumWalletBalancesByCurrency(
  clients: Array<{ walletBalances: WalletBalanceRow[] }>,
): CurrencyWalletTotal[] {
  const totals = new Map<string, CurrencyWalletTotal>();
  for (const client of clients) {
    for (const row of visibleWalletBalances(client.walletBalances)) {
      const currency = row.currency.toUpperCase();
      const current = totals.get(currency) ?? { currency, available: 0, locked: 0 };
      current.available = addAmount(current.available, row.available);
      current.locked = addAmount(current.locked, row.locked);
      totals.set(currency, current);
    }
  }
  return [...totals.values()].sort((a, b) => a.currency.localeCompare(b.currency));
}

/** Sum Real MT5 balance/equity by currency. Demo accounts are ignored. */
export function sumRealMt5ByCurrency(
  clients: Array<{ realMt5Accounts: RealMt5AccountBalance[] }>,
): CurrencyMt5Total[] {
  const totals = new Map<string, CurrencyMt5Total>();
  for (const client of clients) {
    for (const account of client.realMt5Accounts) {
      const currency = account.currency.toUpperCase();
      const current = totals.get(currency) ?? { currency, balance: 0, equity: 0 };
      current.balance = addAmount(current.balance, account.balance);
      current.equity = addAmount(current.equity, account.equity);
      totals.set(currency, current);
    }
  }
  return [...totals.values()].sort((a, b) => a.currency.localeCompare(b.currency));
}

export function sumAdminCurrencyTotals(
  clients: Array<{
    adminUserId: string | null;
    adminName: string | null;
    walletBalances: WalletBalanceRow[];
    realMt5Accounts: RealMt5AccountBalance[];
  }>,
): AdminCurrencyTotals[] {
  const groups = new Map<string, typeof clients>();
  for (const client of clients) {
    const key = client.adminUserId ?? "";
    const list = groups.get(key) ?? [];
    list.push(client);
    groups.set(key, list);
  }
  return [...groups.entries()]
    .map(([adminUserId, rows]) => ({
      adminUserId: adminUserId || null,
      adminName: rows[0]?.adminName?.trim() || (adminUserId ? "Admin" : "Unreferred"),
      clientCount: rows.length,
      walletTotals: sumWalletBalancesByCurrency(rows),
      mt5Totals: sumRealMt5ByCurrency(rows),
    }))
    .sort((a, b) => a.adminName.localeCompare(b.adminName));
}

/** Map persisted Customer ledger wording to the Client labels shown in the UI. */
export function displayClientLedgerText(value: string | null | undefined): string | null {
  if (value == null) return null;
  return value
    .replaceAll("Customer-to-customer", "Client-to-client")
    .replaceAll("customer-to-customer", "client-to-client")
    .replaceAll("Customer wallet transfer", "Client wallet transfer");
}

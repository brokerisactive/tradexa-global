import { fallbackFxRate } from "./fx-fallback.ts";
import type { DashboardPosition, DashboardWallet } from "./dashboard.types.ts";

/** System-funded Demo starting balance. Matches the existing paper-book default. */
export const DEMO_STARTING_BALANCE = 100_000;

export const DEMO_FINANCE_BLOCKED =
  "Demo accounts are system-funded and cannot move money with the Real wallet, Real trading accounts, or other clients.";

export const DEMO_ADMIN_BLOCKED =
  "Admin finance tools act only on Real wallet balances, never on Demo.";

export const DEMO_DEPOSIT_BLOCKED =
  "Deposits credit the Real wallet only. Demo cannot be funded from a deposit.";

export function isDemoKind(kind: string | null | undefined): boolean {
  return kind === "demo";
}

export function isLiveTradingKind(kind: string | null | undefined): boolean {
  return !isDemoKind(kind);
}

/** New client-created MT5 accounts are Real. Existing Standard accounts stay usable. */
export function clientCreatableMt5Kind(kind: string | null | undefined): "real" {
  if (kind === "demo") {
    throw new Error("Demo stays on the Dashboard. Create a Real trading account here.");
  }
  if (kind === "standard") {
    throw new Error("New trading accounts are Real accounts.");
  }
  return "real";
}

export function liveTradingAccounts<T extends { kind: string }>(accounts: T[]): T[] {
  return accounts.filter((account) => isLiveTradingKind(account.kind));
}

export function assertLiveMt5Account(
  account: { kind: string; login?: string } | null | undefined,
  action: string,
): asserts account is { kind: string; login?: string } {
  if (!account) throw new Error("Choose one of your MT5 accounts.");
  if (isDemoKind(account.kind)) {
    throw new Error(`${DEMO_FINANCE_BLOCKED} (${action})`);
  }
}

export function assertRealAdminWallet(wallet: string | null | undefined): asserts wallet is "real" | undefined | null {
  if (isDemoKind(wallet)) throw new Error(DEMO_ADMIN_BLOCKED);
}

export function assertDepositAutoTransferTarget(
  account: { kind: string; clientId?: string } | null | undefined,
  clientId: string,
) {
  if (!account) throw new Error("Choose one of your MT5 accounts for auto-transfer.");
  if (account.clientId && account.clientId !== clientId) {
    throw new Error("Choose one of your MT5 accounts.");
  }
  assertLiveMt5Account(account, "deposit auto-transfer");
}

export function assertWithdrawalSource(source: string | null | undefined) {
  if (isDemoKind(source) || source === "demo_wallet" || source === "demo_mt5") {
    throw new Error("Withdrawals come from the Real wallet only. Demo balances cannot be withdrawn.");
  }
}

export function assertDepositWallet(wallet: string | null | undefined) {
  if (isDemoKind(wallet) || wallet === "demo_wallet" || wallet === "demo_mt5" || wallet === "DEMO") {
    throw new Error(DEMO_DEPOSIT_BLOCKED);
  }
}

/** Client finance pages list Real and Standard accounts only. Demo stays on the Dashboard. */
export function clientFacingTradingAccounts<T extends { kind: string }>(accounts: T[]): T[] {
  return liveTradingAccounts(accounts);
}

export function clientFacingTrades<T extends { wallet: string }>(trades: T[]): T[] {
  return trades.filter((trade) => trade.wallet !== "demo");
}

export function signalTradeWallet(wallet: string | null | undefined): "demo" | "real" {
  return wallet === "demo" ? "demo" : "real";
}

/** Demo signal trades stay on the Demo book. Real signal trades use the Real path. */
export function signalTradeEffects(wallet: string | null | undefined) {
  const book = signalTradeWallet(wallet);
  return {
    book,
    writesLedger: tradeWritesFinancialLedger(book),
    affectsRealWallet: book === "real",
  };
}

/** Demo trades stay on the Demo book. They never write financial ledger rows. */
export function tradeWritesFinancialLedger(wallet: string | null | undefined): boolean {
  return wallet === "real";
}

export function toUsd(amount: number, currency: string | null | undefined): number {
  const code = (currency || "USD").toUpperCase();
  const rate = fallbackFxRate(code, "USD");
  const converted = amount * rate;
  return Number.isFinite(converted) ? Math.round(converted * 10000) / 10000 : 0;
}

export function sumUsd(
  rows: Array<{ amount: number; currency?: string | null }>,
): number {
  return rows.reduce((sum, row) => sum + toUsd(row.amount, row.currency), 0);
}

export function realWalletUsd(
  balances: Array<{ currency: string; available: number; locked: number }>,
): { total: number; available: number } {
  return {
    total: sumUsd(balances.map((row) => ({ amount: row.available + row.locked, currency: row.currency }))),
    available: sumUsd(balances.map((row) => ({ amount: row.available, currency: row.currency }))),
  };
}

export function liveMt5Usd(
  accounts: Array<{ kind: string; currency: string; balance: number; equity: number }>,
): { balance: number; equity: number } {
  const live = accounts.filter((account) => isLiveTradingKind(account.kind));
  return {
    balance: sumUsd(live.map((account) => ({ amount: account.balance, currency: account.currency }))),
    equity: sumUsd(live.map((account) => ({ amount: account.equity, currency: account.currency }))),
  };
}

export function demoMt5Usd(
  accounts: Array<{ kind: string; currency: string; balance: number; equity: number }>,
): { balance: number; equity: number } {
  const demo = accounts.filter((account) => isDemoKind(account.kind));
  return {
    balance: sumUsd(demo.map((account) => ({ amount: account.balance, currency: account.currency }))),
    equity: sumUsd(demo.map((account) => ({ amount: account.equity, currency: account.currency }))),
  };
}

export function markPrice(symbol: string, avgPrice: number, quotes: Record<string, { price: number } | undefined>) {
  const last = quotes[symbol]?.price;
  return last != null && Number.isFinite(last) ? last : avgPrice;
}

export function realPaperEquity(
  real: DashboardWallet,
  positions: DashboardPosition[],
  quotes: Record<string, { price: number } | undefined>,
) {
  return (
    real.cash +
    positions
      .filter((holding) => holding.wallet === "real")
      .reduce((sum, holding) => sum + holding.shares * markPrice(holding.symbol, holding.avgPrice, quotes), 0)
  );
}

/** Real totals never include Demo cash, Demo equity, or Demo free funds. */
export function realAccountTotals(input: {
  realWalletUsd: number;
  realWalletAvailableUsd: number;
  realMt5BalanceUsd: number;
  realMt5EquityUsd: number;
  paperRealCash: number;
  paperRealFreeCash: number;
  paperRealEquity: number;
}) {
  return {
    totalBalance: input.realWalletUsd + input.realMt5BalanceUsd + input.paperRealCash,
    totalEquity: input.realWalletUsd + input.realMt5EquityUsd + input.paperRealEquity,
    availableFunds: input.realWalletAvailableUsd + input.realMt5BalanceUsd + input.paperRealFreeCash,
  };
}

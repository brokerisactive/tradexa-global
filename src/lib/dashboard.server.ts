import { getSql } from "@/lib/db";
import { signalVisibleToClient } from "@/lib/dashboard-math";
import type {
  CashMovement,
  CashMovementKind,
  CashMovementStatus,
  CustomerDashboard,
  DashboardPosition,
} from "@/lib/dashboard.types";
import { loadBook } from "@/lib/orders.server";
import { listMt5Accounts, listTradingHistory, listWallet } from "@/lib/finance.server";
import {
  demoMt5Usd,
  liveMt5Usd,
  realAccountTotals,
  realPaperEquity,
  realWalletUsd,
} from "@/lib/demo-isolation";
import type { ClientStatus, Role, Side, Signal, Viewer, WalletKind } from "@/lib/orders.types";

function num(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function stamp(value: Date | string): string {
  if (value instanceof Date) return value.toISOString();
  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : String(value);
}

function asWallet(value: string | null | undefined): WalletKind {
  return value === "real" ? "real" : "demo";
}

function asKind(value: string | null | undefined): CashMovementKind {
  return value === "withdrawal" ? "withdrawal" : "deposit";
}

function asStatus(value: string | null | undefined): CashMovementStatus {
  if (value === "pending" || value === "failed") return value;
  return "completed";
}

function asRole(value: string | null | undefined): Role | null {
  if (value === "technician" || value === "admin" || value === "support" || value === "client") return value;
  return null;
}

export async function loadCustomerDashboard(viewer: Viewer): Promise<CustomerDashboard> {
  if (viewer.role !== "client" || !viewer.clientId) {
    throw new Error("Client dashboard is for Client accounts.");
  }

  const sql = await getSql();
  const demoBook = await loadBook(null, viewer, "demo");
  const realBook = await loadBook(null, viewer, "real");
  const client = demoBook.clients.find((row) => row.id === viewer.clientId) ?? demoBook.clients[0];
  if (!client) throw new Error("No Client account is linked to this login.");

  const userRows = await sql<{
    emailVerified: boolean | null;
    firstName: string | null;
    surname: string | null;
    phone: string | null;
    country: string | null;
    username: string | null;
  }>`
    select "emailVerified", "firstName", surname, phone, country, username
    from "user"
    where id = ${viewer.userId}
  `;
  const user = userRows[0];

  const referral = await sql<{ referred_by: string | null; admin_user_id: string | null }>`
    select c.referred_by, rc.admin_user_id
    from clients c
    left join referrer_codes rc on rc.id = c.referrer_code_id
    where c.id = ${viewer.clientId}
  `;
  const referredBy = referral[0]?.admin_user_id ?? referral[0]?.referred_by ?? null;

  const statusRows = await sql<{
    status: ClientStatus;
    code: string;
    name: string;
    verification_status: string | null;
    created_at: Date | string;
  }>`
    select status, code, name, verification_status, created_at from clients where id = ${viewer.clientId}
  `;

  const positions: DashboardPosition[] = [
    ...demoBook.positions.map((holding) => ({ ...holding, wallet: "demo" as const })),
    ...realBook.positions.map((holding) => ({ ...holding, wallet: "real" as const })),
  ];

  const movementRows = await sql<{
    id: string;
    amount: number | string;
    created_at: Date | string;
    kind: string | null;
    status: string | null;
    wallet: string | null;
  }>`
    select id, amount, created_at, kind, status, wallet
    from deposits
    where client_id = ${viewer.clientId} and coalesce(wallet, 'real') <> 'demo'
    order by created_at desc
    limit 20
  `;
  const movements: CashMovement[] = movementRows.map((row) => ({
    id: row.id,
    kind: num(row.amount) < 0 ? "withdrawal" : asKind(row.kind),
    amount: Math.abs(num(row.amount)),
    status: asStatus(row.status),
    wallet: asWallet(row.wallet),
    createdAt: stamp(row.created_at),
  }));

  const ledgerMoves = await sql<{
    id: string;
    category: string;
    amount: number | string;
    status: string;
    created_at: Date | string;
  }>`
    select id, category, amount, status, created_at
    from ledger_entries
    where client_id = ${viewer.clientId} and category in ('Deposit', 'Withdrawal')
    order by created_at desc
    limit 20
  `.catch(() => []);
  for (const row of ledgerMoves) {
    movements.push({
      id: row.id,
      kind: row.category === "Withdrawal" ? "withdrawal" : "deposit",
      amount: Math.abs(num(row.amount)),
      status: asStatus(row.status),
      wallet: "real",
      createdAt: stamp(row.created_at),
    });
  }
  movements.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  const signalRows = await sql<{
    id: string;
    symbol: string;
    name: string;
    side: Side;
    conviction: Signal["conviction"];
    note: string | null;
    author_id: string | null;
    author_name: string;
    status: "open" | "closed";
    created_at: Date | string;
    rule_direction: Signal["ruleDirection"];
    rule_percent: number | string | null;
    rule_interval_minutes: number | string | null;
    author_role: string | null;
  }>`
    select
      s.id, s.symbol, s.name, s.side, s.conviction, s.note, s.author_id, s.author_name,
      s.status, s.created_at, s.rule_direction, s.rule_percent, s.rule_interval_minutes,
      st.role as author_role
    from signals s
    left join staff st on st.user_id = s.author_id
    where s.status = 'open'
    order by s.created_at desc
    limit 24
  `;

  const signals: Signal[] = signalRows
    .filter((row) =>
      signalVisibleToClient({
        authorId: row.author_id,
        authorRole: asRole(row.author_role),
        referredBy,
      }),
    )
    .map((row) => ({
      id: row.id,
      symbol: row.symbol,
      name: row.name,
      side: row.side,
      conviction: row.conviction,
      note: row.note,
      authorName: row.author_name,
      status: row.status,
      createdAt: stamp(row.created_at),
      ruleDirection: row.rule_direction ?? null,
      rulePercent: row.rule_percent == null ? null : num(row.rule_percent),
      ruleIntervalMinutes: row.rule_interval_minutes == null ? null : num(row.rule_interval_minutes),
    }));

  return {
    userId: viewer.userId,
    name: viewer.name,
    email: viewer.email,
    role: viewer.role,
    clientId: viewer.clientId,
    accountCode: statusRows[0]?.code ?? client.code,
    accountName: statusRows[0]?.name ?? client.name,
    accountStatus: statusRows[0]?.status ?? client.status,
    verificationStatus:
      statusRows[0]?.verification_status === "approved" || statusRows[0]?.verification_status === "rejected"
        ? statusRows[0].verification_status
        : "pending",
    registeredAt: stamp(statusRows[0]?.created_at ?? new Date()),
    emailVerified: Boolean(user?.emailVerified),
    referredBy,
    profile: {
      firstName: user?.firstName ?? null,
      surname: user?.surname ?? null,
      phone: user?.phone ?? null,
      country: user?.country ?? null,
      username: user?.username ?? null,
    },
    demo: await demoDashboardWallet(viewer.clientId, demoBook.demoCash, demoBook.freeCash),
    real: await realDashboardWallet(
      viewer.clientId,
      realBook.realCash,
      realBook.freeCash,
      positions,
    ),
    positions,
    demoTrades: (await listTradingHistory(viewer.clientId, { wallet: "demo" }).catch(() => [])).map((row) => ({
      id: row.id,
      symbol: row.symbol,
      side: row.side,
      qty: row.qty,
      price: row.price,
      createdAt: row.createdAt,
    })),
    movements,
    signals,
  };
}

async function demoDashboardWallet(clientId: string, paperCash: number, paperFree: number) {
  const accounts = await listMt5Accounts(clientId).catch(() => []);
  const demo = demoMt5Usd(accounts);
  const cash = demo.balance || paperCash;
  return { kind: "demo" as const, cash, freeCash: demo.balance || paperFree };
}

async function realDashboardWallet(
  clientId: string,
  paperCash: number,
  paperFree: number,
  positions: DashboardPosition[],
) {
  const wallet = await listWallet(clientId).catch(() => ({ localCurrency: "USD", balances: [] }));
  const accounts = await listMt5Accounts(clientId).catch(() => []);
  const realWallet = realWalletUsd(wallet.balances);
  const live = liveMt5Usd(accounts);
  const totals = realAccountTotals({
    realWalletUsd: realWallet.total,
    realWalletAvailableUsd: realWallet.available,
    realMt5BalanceUsd: live.balance,
    realMt5EquityUsd: live.equity,
    paperRealCash: paperCash,
    paperRealFreeCash: paperFree,
    paperRealEquity: realPaperEquity({ kind: "real", cash: paperCash, freeCash: paperFree }, positions, {}),
  });
  return { kind: "real" as const, cash: totals.totalBalance, freeCash: totals.availableFunds };
}

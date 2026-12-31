import { getSql, type Sql } from "@/lib/db";
import { assertAdminAccount, assertDeskManager } from "@/lib/admin-access";
import { type WalletAction } from "@/lib/admin-wallet";
import { asAccountStatus, asVerification, type AccountStatus, type VerificationStatus } from "@/lib/account-permissions";
import type { ClientStatus, ReferrerCode, Role, Signal, Viewer, WalletKind } from "@/lib/orders.types";
import { assertRealAdminWallet, demoMt5Usd, liveMt5Usd, realWalletUsd } from "@/lib/demo-isolation";
import { localCurrencyFor } from "@/lib/currency";
import { makeLedgerRef } from "@/lib/ledger-ref";
import { assertAllowedRealCurrency, planRealWalletAction } from "@/lib/real-wallet";
import {
  displayClientLedgerText,
  ForbiddenClientBalancesError,
  assertCanViewClientBalances,
  isRealMt5Kind,
  sumAdminCurrencyTotals,
  sumRealMt5ByCurrency,
  sumWalletBalancesByCurrency,
  visibleWalletBalances,
  type AdminCurrencyTotals,
  type CurrencyMt5Total,
  type CurrencyWalletTotal,
  type RealMt5AccountBalance,
} from "@/lib/client-balances";

export { assertAdminAccount, assertDeskManager };

const STARTING_CASH = 100_000;

export type CustomerWalletBalance = {
  currency: string;
  available: number;
  locked: number;
};

export type ReferredClient = {
  id: string;
  code: string;
  name: string;
  email: string | null;
  username: string | null;
  status: ClientStatus;
  verificationStatus: VerificationStatus;
  accountStatus: AccountStatus;
  referrerCode: string | null;
  adminUserId: string | null;
  adminName: string | null;
  demoCash: number;
  realCash: number;
  walletBalances: CustomerWalletBalance[];
  realMt5Accounts: RealMt5AccountBalance[];
  createdAt: string;
};

export type AdminPaymentAccount = {
  id: string;
  currency: string;
  label: string;
  details: string;
};

export type AdminDirectoryEntry = {
  userId: string;
  name: string;
  email: string;
  emailVerified: boolean;
  role: "admin";
  referrerCodes: string[];
  paymentAccounts: AdminPaymentAccount[];
  customerCount: number;
  clients: ReferredClient[];
};

export type TechnicianDirectory = {
  admins: AdminDirectoryEntry[];
  unassigned: ReferredClient[];
};

export type WalletLedgerRow = {
  id: string;
  clientId: string;
  clientName: string;
  amount: number;
  note: string | null;
  actorName: string | null;
  createdAt: string;
};

export type AdminOverview = {
  name: string;
  email: string;
  scope: "admin" | "technician";
  referrerCodes: ReferrerCode[];
  clientCount: number;
  realTotal: number;
  demoTotal: number;
  realWalletTotals: CurrencyWalletTotal[];
  realMt5Totals: CurrencyMt5Total[];
  adminBalanceTotals: AdminCurrencyTotals[];
  openSignals: number;
  recentClients: ReferredClient[];
  recentLedger: WalletLedgerRow[];
};

export type AdminProfile = {
  name: string;
  email: string;
  username: string | null;
  phone: string | null;
  referrerCodes: ReferrerCode[];
};

type ClientJoinRow = {
  id: string;
  code: string;
  name: string;
  email: string | null;
  username: string | null;
  status: ClientStatus;
  verification_status: string | null;
  account_status: string | null;
  referrer_code: string | null;
  admin_user_id: string | null;
  admin_name: string | null;
  demo_cash: number | string | null;
  real_cash: number | string | null;
  created_at: Date | string;
};

function num(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function stamp(value: Date | string): string {
  if (value instanceof Date) return value.toISOString();
  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : String(value);
}

function mapClient(row: ClientJoinRow, walletBalances: CustomerWalletBalance[] = []): ReferredClient {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    email: row.email,
    username: row.username,
    status: row.status,
    verificationStatus: asVerification(row.verification_status),
    accountStatus: asAccountStatus(row.account_status === "active" && row.status === "restricted" ? "restricted" : row.account_status),
    referrerCode: row.referrer_code,
    adminUserId: row.admin_user_id,
    adminName: row.admin_name,
    demoCash: num(row.demo_cash),
    realCash: num(row.real_cash),
    walletBalances,
    realMt5Accounts: [],
    createdAt: stamp(row.created_at),
  };
}

async function resolveSql(sql?: Sql): Promise<Sql> {
  return sql ?? getSql();
}

const CLIENT_SELECT = `
  c.id, c.code, c.name, coalesce(c.email, u.email) as email, u.username, c.status,
  c.verification_status, c.account_status,
  rc.code as referrer_code,
  coalesce(c.referred_by, rc.admin_user_id) as admin_user_id,
  s.name as admin_name,
  demo.cash as demo_cash, real.cash as real_cash, c.created_at
`;

const CLIENT_JOINS = `
  left join "user" u on u.id = c.user_id
  left join referrer_codes rc on rc.id = c.referrer_code_id
  left join staff s on s.user_id = coalesce(c.referred_by, rc.admin_user_id)
  left join wallets demo on demo.client_id = c.id and demo.kind = 'demo'
  left join wallets real on real.client_id = c.id and real.kind = 'real'
`;

/** Clients who registered with this Admin's referrer code. */
const REFERRED_SQL = `
  c.user_id is not null
  and (
    c.referred_by = $1
    or c.referrer_code_id in (select id from referrer_codes where admin_user_id = $1)
  )
`;

async function ensureWallets(sql: Sql, clientId: string) {
  await sql.query(
    `
    insert into wallets (client_id, kind, cash)
    values ($1, 'demo', $2), ($1, 'real', 0)
    on conflict (client_id, kind) do nothing
    `,
    [clientId, STARTING_CASH],
  );
}

async function loadAllReferrerCodes(sql: Sql): Promise<ReferrerCode[]> {
  const rows = await sql<{
    id: string;
    admin_user_id: string;
    code: string;
    wallet_address: string | null;
    wallet_type: string | null;
    created_at: Date | string;
  }>`
    select id, admin_user_id, code, wallet_address, wallet_type, created_at
    from referrer_codes
    order by created_at desc
  `;
  return rows.map((row) => ({
    id: row.id,
    adminUserId: row.admin_user_id,
    code: row.code,
    walletAddress: row.wallet_address,
    walletType: row.wallet_type,
    createdAt: stamp(row.created_at),
  }));
}

async function loadReferrerCodes(sql: Sql, adminUserId: string): Promise<ReferrerCode[]> {
  const rows = await sql<{
    id: string;
    admin_user_id: string;
    code: string;
    wallet_address: string | null;
    wallet_type: string | null;
    created_at: Date | string;
  }>`
    select id, admin_user_id, code, wallet_address, wallet_type, created_at
    from referrer_codes
    where admin_user_id = ${adminUserId}
    order by created_at desc
  `;
  return rows.map((row) => ({
    id: row.id,
    adminUserId: row.admin_user_id,
    code: row.code,
    walletAddress: row.wallet_address,
    walletType: row.wallet_type,
    createdAt: stamp(row.created_at),
  }));
}

export async function clientBelongsToAdmin(sql: Sql, adminUserId: string, clientId: string): Promise<boolean> {
  const rows = await sql.query<{ id: string }>(
    `
    select c.id
    from clients c
    where c.id = $2
      and ${REFERRED_SQL}
    `,
    [adminUserId, clientId],
  );
  return Boolean(rows[0]);
}

export async function assertAdminOwnsClient(viewer: Viewer, clientId: string, sql?: Sql) {
  assertAdminAccount(viewer);
  const db = await resolveSql(sql);
  const owned = await clientBelongsToAdmin(db, viewer.userId, clientId);
  if (!owned) {
    throw new ForbiddenClientBalancesError("You can only manage Clients who used your Admin referrer code.");
  }
}

export async function assertCanManageClient(viewer: Viewer, clientId: string, sql?: Sql) {
  if (viewer.role !== "admin" && viewer.role !== "technician") {
    throw new ForbiddenClientBalancesError();
  }
  const db = await resolveSql(sql);
  if (viewer.role === "technician") {
    const rows = await db<{ id: string }>`select id from clients where id = ${clientId}`;
    if (!rows[0]) throw new Error("Unknown Client.");
    return;
  }
  await assertAdminOwnsClient(viewer, clientId, db);
}

export async function listVisibleClientIds(viewer: Viewer): Promise<string[] | null> {
  if (viewer.role === "technician") return null;
  if (viewer.role === "client") return viewer.clientId ? [viewer.clientId] : [];
  if (viewer.role !== "admin" && viewer.role !== "support") return [];
  const sql = await getSql();
  const rows = await sql.query<{ id: string }>(
    `
    select c.id
    from clients c
    where ${REFERRED_SQL}
    `,
    [viewer.userId],
  );
  return rows.map((row) => row.id);
}

export async function listReferredClients(adminUserId: string, sql?: Sql): Promise<ReferredClient[]> {
  const db = await resolveSql(sql);
  const rows = await db.query<ClientJoinRow>(
    `
    select ${CLIENT_SELECT}
    from clients c
    ${CLIENT_JOINS}
    where ${REFERRED_SQL}
    order by c.created_at desc, c.name
    `,
    [adminUserId],
  );
  return attachWalletBalances(rows, db);
}

export async function listAllClients(sql?: Sql): Promise<ReferredClient[]> {
  const db = await resolveSql(sql);
  const rows = await db.query<ClientJoinRow>(
    `
    select ${CLIENT_SELECT}
    from clients c
    ${CLIENT_JOINS}
    order by c.created_at desc, c.name
    `,
  );
  return attachWalletBalances(rows, db);
}

async function attachWalletBalances(rows: ClientJoinRow[], sql: Sql): Promise<ReferredClient[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const placeholders = ids.map((_, index) => `$${index + 1}`).join(", ");
  const balances = await sql.query<{
    client_id: string;
    currency: string;
    available: number | string;
    locked: number | string;
  }>(
    `
    select client_id, currency, available, locked
    from wallet_balances
    where client_id in (${placeholders})
    order by currency
    `,
    ids,
  );
  const byClient = new Map<string, CustomerWalletBalance[]>();
  for (const row of balances) {
    const list = byClient.get(row.client_id) ?? [];
    list.push({ currency: row.currency, available: num(row.available), locked: num(row.locked) });
    byClient.set(row.client_id, list);
  }
  const mt5Rows = await sql
    .query<{
      id: string;
      client_id: string;
      login: string;
      kind: string;
      currency: string;
      balance: number | string;
      equity: number | string;
    }>(
      `
      select id, client_id, login, kind, currency, balance, equity
      from mt5_accounts
      where client_id in (${placeholders})
      order by created_at
      `,
      ids,
    )
    .catch(() => []);
  const mt5ByClient = new Map<string, Array<{ id: string; login: string; kind: string; currency: string; balance: number; equity: number }>>();
  for (const row of mt5Rows) {
    const list = mt5ByClient.get(row.client_id) ?? [];
    list.push({
      id: row.id,
      login: row.login,
      kind: row.kind,
      currency: row.currency,
      balance: num(row.balance),
      equity: num(row.equity),
    });
    mt5ByClient.set(row.client_id, list);
  }
  return rows.map((row) => {
    const walletBalances = visibleWalletBalances(byClient.get(row.id) ?? []);
    const accounts = mt5ByClient.get(row.id) ?? [];
    const mapped = mapClient(row, walletBalances);
    const wallet = realWalletUsd(walletBalances);
    const live = liveMt5Usd(accounts);
    const demo = demoMt5Usd(accounts);
    return {
      ...mapped,
      realMt5Accounts: accounts
        .filter((account) => isRealMt5Kind(account.kind))
        .map((account) => ({
          id: account.id,
          login: account.login,
          currency: account.currency,
          balance: account.balance,
          equity: account.equity,
        })),
      realCash: wallet.total + live.balance + mapped.realCash,
      demoCash: demo.balance || mapped.demoCash,
    };
  });
}

export async function listManagedClients(viewer: Viewer, sql?: Sql): Promise<ReferredClient[]> {
  assertCanViewClientBalances(viewer);
  if (viewer.role === "technician") return listAllClients(sql);
  return listReferredClients(viewer.userId, sql);
}

export async function getReferredClient(adminUserId: string, clientId: string, sql?: Sql): Promise<ReferredClient> {
  const db = await resolveSql(sql);
  if (!sql) await ensureWallets(db, clientId);
  const rows = await db.query<ClientJoinRow>(
    `
    select ${CLIENT_SELECT}
    from clients c
    ${CLIENT_JOINS}
    where c.id = $2
      and ${REFERRED_SQL}
    `,
    [adminUserId, clientId],
  );
  if (!rows[0]) {
    throw new ForbiddenClientBalancesError("You can only manage Clients who used your Admin referrer code.");
  }
  const [client] = await attachWalletBalances(rows, db);
  return client;
}

export async function getManagedClient(viewer: Viewer, clientId: string, sql?: Sql): Promise<ReferredClient> {
  await assertCanManageClient(viewer, clientId, sql);
  const db = await resolveSql(sql);
  if (!sql) {
    const { ensureFinance } = await import("@/lib/finance.server");
    await ensureFinance(clientId);
  }
  if (viewer.role === "technician") {
    if (!sql) await ensureWallets(db, clientId);
    return readAnyClient(db, clientId);
  }
  return getReferredClient(viewer.userId, clientId, db);
}

export async function listClientLedger(clientId: string, limit = 30): Promise<WalletLedgerRow[]> {
  const sql = await getSql();
  const ledgerRows = await sql<{
    id: string;
    client_id: string;
    client_name: string;
    amount: number | string;
    note: string | null;
    actor_name: string | null;
    created_at: Date | string;
    currency: string | null;
    ref: string | null;
  }>`
    select e.id, e.client_id, c.name as client_name, e.amount, e.note, e.actor_name, e.created_at, e.currency, e.ref
    from ledger_entries e
    join clients c on c.id = e.client_id
    where e.client_id = ${clientId}
    order by e.created_at desc
    limit ${limit}
  `.catch(() => []);
  if (ledgerRows.length > 0) {
    return ledgerRows.map((row) => ({
      id: row.id,
      clientId: row.client_id,
      clientName: row.client_name,
      amount: num(row.amount),
      note: [row.ref, row.currency, displayClientLedgerText(row.note)].filter(Boolean).join(" · "),
      actorName: row.actor_name,
      createdAt: stamp(row.created_at),
    }));
  }
  const rows = await sql<{
    id: string;
    client_id: string;
    client_name: string;
    amount: number | string;
    note: string | null;
    actor_name: string | null;
    created_at: Date | string;
  }>`
    select d.id, d.client_id, c.name as client_name, d.amount, d.note, d.actor_name, d.created_at
    from deposits d
    join clients c on c.id = d.client_id
    where d.client_id = ${clientId}
    order by d.created_at desc
    limit ${limit}
  `;
  return rows.map((row) => ({
    id: row.id,
    clientId: row.client_id,
    clientName: row.client_name,
    amount: num(row.amount),
    note: row.note,
    actorName: row.actor_name,
    createdAt: stamp(row.created_at),
  }));
}

export async function listAllLedger(limit = 40): Promise<WalletLedgerRow[]> {
  const sql = await getSql();
  const rows = await sql<{
    id: string;
    client_id: string;
    client_name: string;
    amount: number | string;
    note: string | null;
    actor_name: string | null;
    created_at: Date | string;
  }>`
    select d.id, d.client_id, c.name as client_name, d.amount, d.note, d.actor_name, d.created_at
    from deposits d
    join clients c on c.id = d.client_id
    order by d.created_at desc
    limit ${limit}
  `;
  return rows.map((row) => ({
    id: row.id,
    clientId: row.client_id,
    clientName: row.client_name,
    amount: num(row.amount),
    note: row.note,
    actorName: row.actor_name,
    createdAt: stamp(row.created_at),
  }));
}

export async function listManagedLedger(viewer: Viewer, limit = 40): Promise<WalletLedgerRow[]> {
  assertDeskManager(viewer);
  if (viewer.role === "technician") return listAllLedger(limit);
  return listAdminLedger(viewer.userId, limit);
}

export async function listAdminLedger(adminUserId: string, limit = 40): Promise<WalletLedgerRow[]> {
  const sql = await getSql();
  const rows = await sql.query<{
    id: string;
    client_id: string;
    client_name: string;
    amount: number | string;
    note: string | null;
    actor_name: string | null;
    created_at: Date | string;
  }>(
    `
    select d.id, d.client_id, c.name as client_name, d.amount, d.note, d.actor_name, d.created_at
    from deposits d
    join clients c on c.id = d.client_id
    where ${REFERRED_SQL}
    order by d.created_at desc
    limit $2
    `,
    [adminUserId, limit],
  );
  return rows.map((row) => ({
    id: row.id,
    clientId: row.client_id,
    clientName: row.client_name,
    amount: num(row.amount),
    note: row.note,
    actorName: row.actor_name,
    createdAt: stamp(row.created_at),
  }));
}

export async function listDeskSignals(limit = 24): Promise<Signal[]> {
  const sql = await getSql();
  const rows = await sql<{
    id: string;
    symbol: string;
    name: string;
    side: Signal["side"];
    conviction: Signal["conviction"];
    note: string | null;
    author_name: string;
    status: "open" | "closed";
    created_at: Date | string;
    rule_direction: Signal["ruleDirection"];
    rule_percent: number | string | null;
    rule_interval_minutes: number | string | null;
  }>`
    select id, symbol, name, side, conviction, note, author_name, status, created_at,
           rule_direction, rule_percent, rule_interval_minutes
    from signals
    order by created_at desc
    limit ${limit}
  `;
  return rows.map((row) => ({
    id: row.id,
    symbol: row.symbol,
    name: row.name,
    side: row.side,
    conviction: row.conviction,
    note: row.note,
    authorName: row.author_name,
    status: row.status,
    createdAt: stamp(row.created_at),
    ruleDirection: row.rule_direction === "increase" || row.rule_direction === "decrease" ? row.rule_direction : null,
    rulePercent: row.rule_percent == null ? null : num(row.rule_percent),
    ruleIntervalMinutes: row.rule_interval_minutes == null ? null : num(row.rule_interval_minutes),
  }));
}

export async function getAdminOverview(viewer: Viewer): Promise<AdminOverview> {
  assertCanViewClientBalances(viewer);
  const sql = await getSql();
  const clients = await listManagedClients(viewer);
  const referrerCodes =
    viewer.role === "technician" ? [] : await loadReferrerCodes(sql, viewer.userId);
  const signals = await sql<{ n: number | string }>`select count(*) as n from signals where status = 'open'`;
  return {
    name: viewer.name,
    email: viewer.email,
    scope: viewer.role === "technician" ? "technician" : "admin",
    referrerCodes,
    clientCount: clients.length,
    realTotal: clients.reduce((sum, client) => sum + client.realCash, 0),
    demoTotal: clients.reduce((sum, client) => sum + client.demoCash, 0),
    realWalletTotals: sumWalletBalancesByCurrency(clients),
    realMt5Totals: sumRealMt5ByCurrency(clients),
    adminBalanceTotals: viewer.role === "technician" ? sumAdminCurrencyTotals(clients) : [],
    openSignals: num(signals[0]?.n),
    recentClients: clients.slice(0, 5),
    recentLedger: await listManagedLedger(viewer, 8),
  };
}

export async function getAdminProfile(viewer: Viewer): Promise<AdminProfile> {
  assertDeskManager(viewer);
  const sql = await getSql();
  const rows = await sql<{ username: string | null; phone: string | null; name: string | null; email: string | null }>`
    select username, phone, name, email from "user" where id = ${viewer.userId}
  `;
  return {
    name: rows[0]?.name?.trim() || viewer.name,
    email: rows[0]?.email?.trim() || viewer.email,
    username: rows[0]?.username ?? null,
    phone: rows[0]?.phone ?? null,
    referrerCodes: viewer.role === "technician" ? [] : await loadReferrerCodes(sql, viewer.userId),
  };
}

export async function getTechnicianDirectory(viewer: Viewer): Promise<TechnicianDirectory> {
  if (viewer.role !== "technician") throw new Error("Technician only.");
  const sql = await getSql();
  const admins = await sql<{
    user_id: string;
    name: string | null;
    email: string | null;
    referrer_code: string | null;
    email_verified: boolean | null;
  }>`
    select s.user_id, s.name, s.email, s.referrer_code, u."emailVerified" as email_verified
    from staff s
    left join "user" u on u.id = s.user_id
    where s.role = 'admin'
    order by s.name, s.email
  `;
  const codes = await loadAllReferrerCodes(sql);
  const payments = await sql<{
    id: string;
    admin_user_id: string | null;
    currency: string;
    label: string;
    details: string;
  }>`
    select id, admin_user_id, currency, label, details
    from payment_accounts
    order by created_at desc
  `;
  const clients = await listAllClients();
  const entries: AdminDirectoryEntry[] = admins.map((admin) => {
    const referrerCodes = [
      ...new Set(
        [
          admin.referrer_code,
          ...codes.filter((row) => row.adminUserId === admin.user_id).map((row) => row.code),
        ].filter((code): code is string => Boolean(code)),
      ),
    ];
    const linked = clients.filter((client) => client.adminUserId === admin.user_id);
    return {
      userId: admin.user_id,
      name: admin.name?.trim() || "Admin",
      email: admin.email?.trim() || "",
      emailVerified: Boolean(admin.email_verified),
      role: "admin" as const,
      referrerCodes,
      paymentAccounts: payments
        .filter((row) => row.admin_user_id === admin.user_id)
        .map((row) => ({ id: row.id, currency: row.currency, label: row.label, details: row.details })),
      customerCount: linked.length,
      clients: linked,
    };
  });
  const assigned = new Set(entries.flatMap((entry) => entry.clients.map((client) => client.id)));
  return {
    admins: entries,
    unassigned: clients.filter((client) => !assigned.has(client.id)),
  };
}

export async function manageClientWallet(input: {
  viewer: Viewer;
  clientId: string;
  wallet: WalletKind;
  action: WalletAction;
  amount: number;
  note: string | null;
  currency?: string | null;
  idempotencyKey?: string | null;
}): Promise<{ client: ReferredClient; message: string; ledger: WalletLedgerRow[] }> {
  const { viewer, clientId, wallet, action, amount, note } = input;
  assertRealAdminWallet(wallet);
  await assertCanManageClient(viewer, clientId);

  const sql = await getSql();
  const exists = await sql<{ id: string }>`select id from clients where id = ${clientId}`;
  if (!exists[0]) throw new Error("Unknown Client.");
  const { ensureFinance } = await import("@/lib/finance.server");
  await ensureFinance(clientId);

  const profile = await sql<{ country: string | null; phone: string | null; phoneCountryCode: string | null }>`
    select u.country, u.phone, u."phoneCountryCode"
    from clients c
    left join "user" u on u.id = c.user_id
    where c.id = ${clientId}
  `;
  const local = localCurrencyFor(profile[0]?.country, profile[0]?.phoneCountryCode, profile[0]?.phone);
  const currency = assertAllowedRealCurrency(input.currency || "USD", local);

  if (input.idempotencyKey) {
    const prior = await sql<{ ref: string }>`
      select ref from ledger_entries where idempotency_key = ${input.idempotencyKey}
    `;
    if (prior[0]) {
      const client = await getManagedClient(viewer, clientId);
      return { client, message: "Balance unchanged.", ledger: await listClientLedger(clientId) };
    }
  }

  const currentRows = await sql<{ available: number | string }>`
    select available from wallet_balances where client_id = ${clientId} and currency = ${currency}
  `;
  const existing = currentRows[0] ? num(currentRows[0].available) : null;
  const change = planRealWalletAction(existing, action, amount);
  if (change.delta === 0) {
    const client = await getManagedClient(viewer, clientId);
    return { client, message: "Balance unchanged.", ledger: await listClientLedger(clientId) };
  }

  await sql.query(
    `
    insert into wallet_balances (client_id, currency, available, locked)
    values ($1, $2, $3, 0)
    on conflict (client_id, currency) do update set available = $3
    `,
    [clientId, currency, change.next],
  );

  const ref = makeLedgerRef();
  await sql.query(
    `
    insert into ledger_entries (
      id, ref, client_id, category, currency, amount, status, note, actor_id, actor_name, idempotency_key
    ) values ($1,$2,$3,$4,$5,$6,'completed',$7,$8,$9,$10)
    `,
    [
      crypto.randomUUID(),
      ref,
      clientId,
      "Adjustment",
      currency,
      change.delta,
      note,
      viewer.userId,
      viewer.name,
      input.idempotencyKey ?? null,
    ],
  );

  const client = await getManagedClient(viewer, clientId);
  const verb = action === "credit" ? "Credited" : action === "debit" ? "Debited" : "Set";
  return {
    client,
    message: `${verb} Real ${currency} wallet. New balance ${change.next.toFixed(2)} ${currency}. Reference ${ref}.`,
    ledger: await listClientLedger(clientId),
  };
}

async function readAnyClient(sql: Sql, clientId: string): Promise<ReferredClient> {
  const rows = await sql.query<ClientJoinRow>(
    `
    select ${CLIENT_SELECT}
    from clients c
    ${CLIENT_JOINS}
    where c.id = $1
    `,
    [clientId],
  );
  if (!rows[0]) throw new Error("Unknown Client.");
  const [client] = await attachWalletBalances(rows, sql);
  return client;
}

export async function getAdminDirectoryEntry(viewer: Viewer, adminUserId: string): Promise<AdminDirectoryEntry> {
  const directory = await getTechnicianDirectory(viewer);
  const entry = directory.admins.find((admin) => admin.userId === adminUserId);
  if (!entry) throw new Error("Unknown Admin.");
  return entry;
}

export async function applySignedWalletDelta(input: {
  viewer: Viewer;
  clientId: string;
  wallet: WalletKind;
  amount: number;
}): Promise<{ ok: true; message: string }> {
  const action: WalletAction = input.amount > 0 ? "credit" : "debit";
  const result = await manageClientWallet({
    viewer: input.viewer,
    clientId: input.clientId,
    wallet: input.wallet,
    action,
    amount: Math.abs(input.amount),
    note: null,
  });
  return { ok: true, message: result.message };
}

export function isStaffRole(role: Role) {
  return role === "technician" || role === "admin" || role === "support";
}

import { getSql, type Sql } from "@/lib/db";
import { applyWalletAction, type WalletAction } from "@/lib/admin-wallet";
import type { ClientStatus, ReferrerCode, Role, Signal, Viewer, WalletKind } from "@/lib/orders.types";

const STARTING_CASH = 100_000;

export type ReferredClient = {
  id: string;
  code: string;
  name: string;
  email: string | null;
  username: string | null;
  status: ClientStatus;
  referrerCode: string | null;
  demoCash: number;
  realCash: number;
  createdAt: string;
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
  referrerCodes: ReferrerCode[];
  clientCount: number;
  realTotal: number;
  demoTotal: number;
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
  referrer_code: string | null;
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

function mapClient(row: ClientJoinRow): ReferredClient {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    email: row.email,
    username: row.username,
    status: row.status,
    referrerCode: row.referrer_code,
    demoCash: num(row.demo_cash),
    realCash: num(row.real_cash),
    createdAt: stamp(row.created_at),
  };
}

export function assertAdminAccount(viewer: Viewer) {
  if (viewer.role !== "admin") throw new Error("Admin only.");
}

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

export async function assertAdminOwnsClient(viewer: Viewer, clientId: string) {
  assertAdminAccount(viewer);
  const sql = await getSql();
  const owned = await clientBelongsToAdmin(sql, viewer.userId, clientId);
  if (!owned) throw new Error("You can only manage users who used your referrer code.");
}

export async function listReferredClients(adminUserId: string): Promise<ReferredClient[]> {
  const sql = await getSql();
  const rows = await sql.query<ClientJoinRow>(
    `
    select
      c.id, c.code, c.name, coalesce(c.email, u.email) as email, u.username, c.status,
      rc.code as referrer_code,
      demo.cash as demo_cash, real.cash as real_cash, c.created_at
    from clients c
    left join "user" u on u.id = c.user_id
    left join referrer_codes rc on rc.id = c.referrer_code_id
    left join wallets demo on demo.client_id = c.id and demo.kind = 'demo'
    left join wallets real on real.client_id = c.id and real.kind = 'real'
    where ${REFERRED_SQL}
    order by c.created_at desc, c.name
    `,
    [adminUserId],
  );
  return rows.map(mapClient);
}

export async function getReferredClient(adminUserId: string, clientId: string): Promise<ReferredClient> {
  const sql = await getSql();
  await ensureWallets(sql, clientId);
  const rows = await sql.query<ClientJoinRow>(
    `
    select
      c.id, c.code, c.name, coalesce(c.email, u.email) as email, u.username, c.status,
      rc.code as referrer_code,
      demo.cash as demo_cash, real.cash as real_cash, c.created_at
    from clients c
    left join "user" u on u.id = c.user_id
    left join referrer_codes rc on rc.id = c.referrer_code_id
    left join wallets demo on demo.client_id = c.id and demo.kind = 'demo'
    left join wallets real on real.client_id = c.id and real.kind = 'real'
    where c.id = $2
      and ${REFERRED_SQL}
    `,
    [adminUserId, clientId],
  );
  if (!rows[0]) throw new Error("You can only manage users who used your referrer code.");
  return mapClient(rows[0]);
}

export async function listClientLedger(clientId: string, limit = 30): Promise<WalletLedgerRow[]> {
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
  assertAdminAccount(viewer);
  const sql = await getSql();
  const clients = await listReferredClients(viewer.userId);
  const referrerCodes = await loadReferrerCodes(sql, viewer.userId);
  const signals = await sql<{ n: number | string }>`select count(*) as n from signals where status = 'open'`;
  return {
    name: viewer.name,
    email: viewer.email,
    referrerCodes,
    clientCount: clients.length,
    realTotal: clients.reduce((sum, client) => sum + client.realCash, 0),
    demoTotal: clients.reduce((sum, client) => sum + client.demoCash, 0),
    openSignals: num(signals[0]?.n),
    recentClients: clients.slice(0, 5),
    recentLedger: await listAdminLedger(viewer.userId, 8),
  };
}

export async function getAdminProfile(viewer: Viewer): Promise<AdminProfile> {
  assertAdminAccount(viewer);
  const sql = await getSql();
  const rows = await sql<{ username: string | null; phone: string | null; name: string | null; email: string | null }>`
    select username, phone, name, email from "user" where id = ${viewer.userId}
  `;
  return {
    name: rows[0]?.name?.trim() || viewer.name,
    email: rows[0]?.email?.trim() || viewer.email,
    username: rows[0]?.username ?? null,
    phone: rows[0]?.phone ?? null,
    referrerCodes: await loadReferrerCodes(sql, viewer.userId),
  };
}

export async function manageClientWallet(input: {
  viewer: Viewer;
  clientId: string;
  wallet: WalletKind;
  action: WalletAction;
  amount: number;
  note: string | null;
}): Promise<{ client: ReferredClient; message: string; ledger: WalletLedgerRow[] }> {
  const { viewer, clientId, wallet, action, amount, note } = input;
  if (viewer.role === "admin") {
    await assertAdminOwnsClient(viewer, clientId);
  } else if (viewer.role !== "technician") {
    throw new Error("Admin only.");
  }

  const sql = await getSql();
  const exists = await sql<{ id: string }>`select id from clients where id = ${clientId}`;
  if (!exists[0]) throw new Error("Unknown client.");
  await ensureWallets(sql, clientId);

  const currentRows = await sql<{ cash: number | string }>`
    select cash from wallets where client_id = ${clientId} and kind = ${wallet}
  `;
  const current = num(currentRows[0]?.cash);
  const change = applyWalletAction(current, action, amount);
  if (change.delta === 0) {
    const client =
      viewer.role === "admin"
        ? await getReferredClient(viewer.userId, clientId)
        : await readAnyClient(sql, clientId);
    return { client, message: "Balance unchanged.", ledger: await listClientLedger(clientId) };
  }

  const updated = await sql.query<{ cash: number | string }>(
    `
    update wallets
    set cash = $3
    where client_id = $1 and kind = $2 and cash = $4
    returning cash
    `,
    [clientId, wallet, change.next, current],
  );
  if (!updated[0]) throw new Error("The wallet changed while you were saving. Try again.");

  await sql.query(
    `
    insert into deposits (id, client_id, amount, note, actor_id, actor_name)
    values ($1, $2, $3, $4, $5, $6)
    `,
    [crypto.randomUUID(), clientId, change.delta, note, viewer.userId, viewer.name],
  );

  const client =
    viewer.role === "admin" ? await getReferredClient(viewer.userId, clientId) : await readAnyClient(sql, clientId);
  const label = wallet === "real" ? "Real" : "Demo";
  const verb = action === "credit" ? "Credited" : action === "debit" ? "Debited" : "Set";
  return {
    client,
    message: `${verb} ${label} wallet. New balance $${client[wallet === "real" ? "realCash" : "demoCash"].toFixed(2)}.`,
    ledger: await listClientLedger(clientId),
  };
}

async function readAnyClient(sql: Sql, clientId: string): Promise<ReferredClient> {
  const rows = await sql.query<ClientJoinRow>(
    `
    select
      c.id, c.code, c.name, coalesce(c.email, u.email) as email, u.username, c.status,
      rc.code as referrer_code,
      demo.cash as demo_cash, real.cash as real_cash, c.created_at
    from clients c
    left join "user" u on u.id = c.user_id
    left join referrer_codes rc on rc.id = c.referrer_code_id
    left join wallets demo on demo.client_id = c.id and demo.kind = 'demo'
    left join wallets real on real.client_id = c.id and real.kind = 'real'
    where c.id = $1
    `,
    [clientId],
  );
  if (!rows[0]) throw new Error("Unknown client.");
  return mapClient(rows[0]);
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

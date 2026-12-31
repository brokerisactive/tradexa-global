import { getSql, type Sql } from "@/lib/db";
import { listVisibleClientIds } from "@/lib/admin-clients.server";
import { signalVisibleToClient } from "@/lib/dashboard-math";
import { fetchQuote, fetchQuotes } from "@/lib/market.server";
import type {
  Book,
  BookFill,
  BookPosition,
  ClientAccount,
  ClientNote,
  ClientOrder,
  ClientStatus,
  Conviction,
  OrderType,
  PlaceResult,
  Side,
  Signal,
  Viewer,
  WalletKind,
} from "@/lib/orders.types";

const STARTING_CASH = 100_000;

type ClientRow = {
  id: string;
  code: string;
  name: string;
  status: ClientStatus;
  cash: number | string;
  user_id?: string | null;
  email?: string | null;
  created_at: Date | string;
};

type OrderRow = {
  id: string;
  client_id: string;
  client_code?: string | null;
  client_name?: string | null;
  symbol: string;
  name: string;
  side: Side;
  order_type: OrderType;
  qty: number | string;
  limit_price: number | string | null;
  filled_qty: number | string;
  avg_fill: number | string | null;
  status: ClientOrder["status"];
  reason: string | null;
  created_at: Date | string;
  wallet?: string | null;
};

function num(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function maybeNum(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = num(value);
  return Number.isFinite(n) ? n : null;
}

function stamp(value: Date | string): string {
  if (value instanceof Date) return value.toISOString();
  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : String(value);
}

function mapClient(row: ClientRow): ClientAccount {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    status: row.status,
    cash: num(row.cash),
    userId: row.user_id ?? null,
    email: row.email ?? null,
    createdAt: stamp(row.created_at),
  };
}

function mapOrder(row: OrderRow): ClientOrder {
  return {
    id: row.id,
    clientId: row.client_id,
    clientCode: row.client_code ?? "",
    clientName: row.client_name ?? "",
    symbol: row.symbol,
    name: row.name,
    side: row.side,
    orderType: row.order_type,
    qty: num(row.qty),
    limitPrice: maybeNum(row.limit_price),
    filledQty: num(row.filled_qty),
    avgFill: maybeNum(row.avg_fill),
    status: row.status,
    reason: row.reason,
    createdAt: stamp(row.created_at),
    wallet: row.wallet === "real" ? "real" : "demo",
  };
}

const ORDER_RETURNING = `
  id, client_id, symbol, name, side, order_type, qty, limit_price, filled_qty, avg_fill, status, reason, created_at, wallet
`;

function asWallet(value: string | null | undefined): WalletKind {
  return value === "real" ? "real" : "demo";
}

function isUnique(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String(error.code) : "";
  if (code === "23505") return true;
  const message = "message" in error ? String(error.message) : "";
  return /unique/i.test(message);
}

async function readBook(
  sql: Sql,
  preferredId: string | null,
  sweep: boolean,
  viewer: Viewer,
  wallet: WalletKind = "demo",
): Promise<Book> {
  if (sweep) await sweepWorking(sql);
  const locked = viewer.role === "client" ? viewer.clientId : null;
  const visibleIds = await listVisibleClientIds(viewer);
  const allowed = visibleIds ? new Set(visibleIds) : null;

  const clients = (
    await sql<ClientRow>`
      select id, code, name, status, cash, user_id, email, created_at
      from clients
      order by created_at, name
    `
  )
    .map(mapClient)
    .filter((client) => (locked ? client.id === locked : allowed ? allowed.has(client.id) : true));

  const selected = clients.find((client) => client.id === (locked ?? preferredId)) ?? clients[0];
  if (!selected) throw new Error("No Customer accounts on the desk.");

  await ensureWallets(sql, selected.id);

  const walletRows = await sql<{ kind: string; cash: number | string }>`
    select kind, cash from wallets where client_id = ${selected.id}
  `;
  const demoCash = num(walletRows.find((row) => row.kind === "demo")?.cash);
  const realCash = num(walletRows.find((row) => row.kind === "real")?.cash);
  const cash = wallet === "real" ? realCash : demoCash;

  const reservedRows = await sql<{ hold: number | string }>`
    select coalesce(sum((qty - filled_qty) * limit_price), 0) as hold
    from orders
    where status = 'working' and side = 'buy' and client_id = ${selected.id} and wallet = ${wallet}
  `;
  const reserved = num(reservedRows[0]?.hold);

  const positions = (
    await sql<{ symbol: string; name: string; shares: number | string; avg_price: number | string }>`
      select symbol, name, shares, avg_price
      from client_positions
      where client_id = ${selected.id} and wallet = ${wallet} and shares > 0.0000001
      order by symbol
    `
  ).map(
    (row): BookPosition => ({
      symbol: row.symbol,
      name: row.name,
      shares: num(row.shares),
      avgPrice: num(row.avg_price),
    }),
  );

  const orders = (
    await sql<OrderRow>`
      select
        o.id, o.client_id, c.code as client_code, c.name as client_name,
        o.symbol, o.name, o.side, o.order_type, o.qty, o.limit_price,
        o.filled_qty, o.avg_fill, o.status, o.reason, o.created_at, o.wallet
      from orders o
      join clients c on c.id = o.client_id
      where (${locked ?? ""} = '' or o.client_id = ${locked ?? selected.id})
        and o.wallet = ${wallet}
      order by o.created_at desc
      limit 40
    `
  )
    .map(mapOrder)
    .filter((order) => (locked ? order.clientId === locked : allowed ? allowed.has(order.clientId) : true));

  const fills = (
    await sql<{
      id: string;
      order_id: string;
      client_id: string;
      symbol: string;
      side: Side;
      qty: number | string;
      price: number | string;
      created_at: Date | string;
    }>`
      select id, order_id, client_id, symbol, side, qty, price, created_at
      from fills
      where wallet = ${wallet}
      order by created_at desc
      limit 16
    `
  )
    .map(
      (row): BookFill => ({
        id: row.id,
        orderId: row.order_id,
        clientId: row.client_id,
        symbol: row.symbol,
        side: row.side,
        qty: num(row.qty),
        price: num(row.price),
        createdAt: stamp(row.created_at),
      }),
    )
    .filter((fill) => (locked ? fill.clientId === locked : allowed ? allowed.has(fill.clientId) : true));

  const signals = await listSignals(sql, viewer, selected.id);

  return {
    selectedId: selected.id,
    wallet,
    clients,
    cash,
    freeCash: Math.round((cash - reserved) * 100) / 100,
    demoCash,
    realCash,
    positions,
    orders,
    fills,
    signals,
    viewer,
  };
}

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

async function listSignals(sql: Sql, viewer: Viewer, clientId: string): Promise<Signal[]> {
  const rows = await sql<{
    id: string;
    symbol: string;
    name: string;
    side: Side;
    conviction: Conviction;
    note: string | null;
    author_id: string | null;
    author_name: string;
    status: "open" | "closed";
    created_at: Date | string;
    author_role: string | null;
  }>`
    select
      s.id, s.symbol, s.name, s.side, s.conviction, s.note, s.author_id, s.author_name,
      s.status, s.created_at, st.role as author_role
    from signals s
    left join staff st on st.user_id = s.author_id
    where s.status = 'open'
    order by s.created_at desc
    limit 24
  `;

  let referredBy: string | null = null;
  if (viewer.role === "client") {
    const referral = await sql<{ referred_by: string | null; admin_user_id: string | null }>`
      select c.referred_by, rc.admin_user_id
      from clients c
      left join referrer_codes rc on rc.id = c.referrer_code_id
      where c.id = ${clientId}
    `;
    referredBy = referral[0]?.admin_user_id ?? referral[0]?.referred_by ?? null;
  }

  return rows
    .filter((row) => {
      if (viewer.role !== "client") return true;
      const authorRole =
        row.author_role === "technician" ||
        row.author_role === "admin" ||
        row.author_role === "support" ||
        row.author_role === "client"
          ? row.author_role
          : null;
      return signalVisibleToClient({
        authorId: row.author_id,
        authorRole,
        referredBy,
      });
    })
    .slice(0, 12)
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
    }));
}

async function sweepWorking(sql: Sql) {
  const working = await sql<{
    id: string;
    symbol: string;
    side: Side;
    limit_price: number | string | null;
  }>`
    select id, symbol, side, limit_price
    from orders
    where status = 'working'
    order by created_at asc
    limit 16
  `;
  if (working.length === 0) return;

  let quotes;
  try {
    quotes = await fetchQuotes(working.map((row) => row.symbol));
  } catch {
    return;
  }
  const bySymbol = new Map(quotes.map((quote) => [quote.symbol, quote.price]));

  for (const order of working) {
    const price = bySymbol.get(order.symbol);
    const limit = maybeNum(order.limit_price);
    if (price == null || limit == null) continue;
    const crossed = order.side === "buy" ? price <= limit : price >= limit;
    if (!crossed) continue;
    if (order.side === "buy") await fillWorkingBuy(sql, order.id, price);
    else await fillWorkingSell(sql, order.id, price);
  }
}

async function fillWorkingBuy(sql: Sql, id: string, price: number) {
  await sql.query(
    `
    with target as (
      select id, client_id, wallet, symbol, name, (qty - filled_qty) as leaves
      from orders
      where id = $1 and status = 'working' and side = 'buy'
      for update
    ),
    priced as (
      select id, client_id, wallet, symbol, name, leaves, round(leaves * $2::numeric, 4) as notional
      from target
    ),
    upd_cash as (
      update wallets
      set cash = cash - (select notional from priced)
      where client_id = (select client_id from priced)
        and kind = (select wallet from priced)
        and exists (select 1 from priced)
        and cash + 0.0001 >= (select notional from priced)
      returning client_id
    ),
    upd_ord as (
      update orders o
      set status = 'filled',
          filled_qty = o.qty,
          avg_fill = $2,
          updated_at = now()
      where o.id = $1
        and o.status = 'working'
        and exists (select 1 from upd_cash)
      returning o.id
    ),
    ins_fill as (
      insert into fills (id, order_id, client_id, wallet, symbol, side, qty, price)
      select $3, p.id, p.client_id, p.wallet, p.symbol, 'buy', p.leaves, $2
      from priced p
      where exists (select 1 from upd_ord)
      returning id
    )
    insert into client_positions (client_id, wallet, symbol, name, shares, avg_price)
    select p.client_id, p.wallet, p.symbol, p.name, p.leaves, $2
    from priced p
    where exists (select 1 from upd_ord)
    on conflict (client_id, wallet, symbol) do update set
      name = excluded.name,
      avg_price = (client_positions.shares * client_positions.avg_price + excluded.shares * excluded.avg_price)
        / nullif(client_positions.shares + excluded.shares, 0),
      shares = client_positions.shares + excluded.shares
    `,
    [id, price, crypto.randomUUID()],
  );
}

async function fillWorkingSell(sql: Sql, id: string, price: number) {
  await sql.query(
    `
    with target as (
      select id, client_id, wallet, symbol, (qty - filled_qty) as leaves
      from orders
      where id = $1 and status = 'working' and side = 'sell'
      for update
    ),
    priced as (
      select id, client_id, wallet, symbol, leaves, round(leaves * $2::numeric, 4) as notional
      from target
    ),
    upd_pos as (
      update client_positions
      set shares = shares - p.leaves
      from priced p
      where client_positions.client_id = p.client_id
        and client_positions.wallet = p.wallet
        and client_positions.symbol = p.symbol
        and client_positions.shares + 0.0000001 >= p.leaves
      returning client_positions.symbol
    ),
    upd_cash as (
      update wallets
      set cash = cash + (select notional from priced)
      where client_id = (select client_id from priced)
        and kind = (select wallet from priced)
        and exists (select 1 from upd_pos)
      returning client_id
    ),
    upd_ord as (
      update orders
      set status = 'filled',
          filled_qty = qty,
          avg_fill = $2,
          updated_at = now()
      where id = $1
        and status = 'working'
        and exists (select 1 from upd_cash)
      returning id
    )
    insert into fills (id, order_id, client_id, wallet, symbol, side, qty, price)
    select $3, p.id, p.client_id, p.wallet, p.symbol, 'sell', p.leaves, $2
    from priced p
    where exists (select 1 from upd_ord)
    `,
    [id, price, crypto.randomUUID()],
  );
}

async function insertOrder(
  sql: Sql,
  input: {
    clientId: string;
    symbol: string;
    name: string;
    side: Side;
    orderType: OrderType;
    qty: number;
    limitPrice: number | null;
    status: ClientOrder["status"];
    reason: string | null;
    avgFill: number | null;
    wallet: WalletKind;
  },
): Promise<ClientOrder | null> {
  const id = crypto.randomUUID();
  const filled = input.status === "filled";
  const rows = await sql.query<OrderRow>(
    `
    insert into orders (
      id, client_id, wallet, symbol, name, side, order_type, qty, limit_price,
      filled_qty, avg_fill, status, reason
    )
    values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
    returning ${ORDER_RETURNING}
    `,
    [
      id,
      input.clientId,
      input.wallet,
      input.symbol,
      input.name,
      input.side,
      input.orderType,
      input.qty,
      input.limitPrice,
      filled ? input.qty : 0,
      input.avgFill,
      input.status,
      input.reason,
    ],
  );
  return rows[0] ? mapOrder(rows[0]) : null;
}

function money(value: number) {
  return value.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

function filledMessage(side: Side, qty: number, symbol: string, price: number, orderType: OrderType) {
  const verb = side === "buy" ? "Filled buy" : "Filled sell";
  const how = orderType === "limit" ? " (limit crossed)" : "";
  return `${verb} ${qty} ${symbol} at ${money(price)}${how}`;
}

async function takeBuy(
  sql: Sql,
  input: {
    clientId: string;
    wallet: WalletKind;
    symbol: string;
    name: string;
    orderType: OrderType;
    qty: number;
    price: number;
    limitPrice: number | null;
  },
): Promise<ClientOrder | null> {
  const notional = Math.round(input.qty * input.price * 100) / 100;
  const id = crypto.randomUUID();
  const rows = await sql.query<{ symbol: string }>(
    `
    with reserved as (
      select coalesce(sum((qty - filled_qty) * limit_price), 0) as hold
      from orders
      where status = 'working' and side = 'buy' and client_id = $1 and wallet = $11
    ),
    gate as (
      select cash
      from wallets
      where client_id = $1
        and kind = $11
        and cash - (select hold from reserved) + 0.0001 >= $2
        and exists (select 1 from clients where id = $1 and status = 'active')
    ),
    upd as (
      update wallets
      set cash = cash - $2
      where client_id = $1 and kind = $11 and exists (select 1 from gate)
      returning cash
    ),
    ord as (
      insert into orders (
        id, client_id, wallet, symbol, name, side, order_type, qty, limit_price,
        filled_qty, avg_fill, status, reason
      )
      select $3, $1, $11, $4, $5, 'buy', $6, $7, $8, $7, $9, 'filled', null
      where exists (select 1 from upd)
      returning id
    ),
    fil as (
      insert into fills (id, order_id, client_id, wallet, symbol, side, qty, price)
      select $10, id, $1, $11, $4, 'buy', $7, $9 from ord
      returning id
    )
    insert into client_positions (client_id, wallet, symbol, name, shares, avg_price)
    select $1, $11, $4, $5, $7, $9 from ord
    on conflict (client_id, wallet, symbol) do update set
      name = excluded.name,
      avg_price = (client_positions.shares * client_positions.avg_price + excluded.shares * excluded.avg_price)
        / nullif(client_positions.shares + excluded.shares, 0),
      shares = client_positions.shares + excluded.shares
    returning symbol
    `,
    [
      input.clientId,
      notional,
      id,
      input.symbol,
      input.name,
      input.orderType,
      input.qty,
      input.limitPrice,
      input.price,
      crypto.randomUUID(),
      input.wallet,
    ],
  );
  if (rows.length === 0) return null;
  const created = await sql<OrderRow>`
    select id, client_id, symbol, name, side, order_type, qty, limit_price, filled_qty, avg_fill, status, reason, created_at
    from orders
    where id = ${id}
  `;
  return created[0] ? mapOrder(created[0]) : null;
}

async function takeSell(
  sql: Sql,
  input: {
    clientId: string;
    wallet: WalletKind;
    symbol: string;
    name: string;
    orderType: OrderType;
    qty: number;
    price: number;
    limitPrice: number | null;
  },
): Promise<ClientOrder | null> {
  const notional = Math.round(input.qty * input.price * 100) / 100;
  const id = crypto.randomUUID();
  const rows = await sql.query<{ order_id: string }>(
    `
    with reserved as (
      select coalesce(sum(qty - filled_qty), 0) as hold
      from orders
      where status = 'working' and side = 'sell' and client_id = $1 and wallet = $11 and symbol = $4
    ),
    gate as (
      select shares
      from client_positions
      where client_id = $1
        and wallet = $11
        and symbol = $4
        and shares - (select hold from reserved) + 0.0000001 >= $7
    ),
    upd_pos as (
      update client_positions
      set shares = shares - $7
      where client_id = $1 and wallet = $11 and symbol = $4 and exists (select 1 from gate)
      returning symbol
    ),
    upd_cash as (
      update wallets
      set cash = cash + $2
      where client_id = $1 and kind = $11 and exists (select 1 from upd_pos)
      returning cash
    ),
    ord as (
      insert into orders (
        id, client_id, wallet, symbol, name, side, order_type, qty, limit_price,
        filled_qty, avg_fill, status, reason
      )
      select $3, $1, $11, $4, $5, 'sell', $6, $7, $8, $7, $9, 'filled', null
      where exists (select 1 from upd_cash)
      returning id
    )
    insert into fills (id, order_id, client_id, wallet, symbol, side, qty, price)
    select $10, id, $1, $11, $4, 'sell', $7, $9 from ord
    returning order_id
    `,
    [
      input.clientId,
      notional,
      id,
      input.symbol,
      input.name,
      input.orderType,
      input.qty,
      input.limitPrice,
      input.price,
      crypto.randomUUID(),
      input.wallet,
    ],
  );
  if (rows.length === 0) return null;
  const created = await sql<OrderRow>`
    select id, client_id, symbol, name, side, order_type, qty, limit_price, filled_qty, avg_fill, status, reason, created_at
    from orders
    where id = ${id}
  `;
  return created[0] ? mapOrder(created[0]) : null;
}

async function restLimit(
  sql: Sql,
  input: {
    clientId: string;
    wallet: WalletKind;
    symbol: string;
    name: string;
    side: Side;
    qty: number;
    limitPrice: number;
  },
): Promise<ClientOrder | null> {
  const id = crypto.randomUUID();
  if (input.side === "buy") {
    const notional = Math.round(input.qty * input.limitPrice * 100) / 100;
    const rows = await sql.query<OrderRow>(
      `
      with reserved as (
        select coalesce(sum((qty - filled_qty) * limit_price), 0) as hold
        from orders
        where status = 'working' and side = 'buy' and client_id = $1 and wallet = $8
      ),
      gate as (
        select 1
        from wallets
        where client_id = $1
          and kind = $8
          and cash - (select hold from reserved) + 0.0001 >= $2
          and exists (select 1 from clients where id = $1 and status = 'active')
      )
      insert into orders (
        id, client_id, wallet, symbol, name, side, order_type, qty, limit_price,
        filled_qty, avg_fill, status, reason
      )
      select $3, $1, $8, $4, $5, 'buy', 'limit', $6, $7, 0, null, 'working', null
      where exists (select 1 from gate)
      returning ${ORDER_RETURNING}
      `,
      [input.clientId, notional, id, input.symbol, input.name, input.qty, input.limitPrice, input.wallet],
    );
    return rows[0] ? mapOrder(rows[0]) : null;
  }

  const rows = await sql.query<OrderRow>(
    `
    with reserved as (
      select coalesce(sum(qty - filled_qty), 0) as hold
      from orders
      where status = 'working' and side = 'sell' and client_id = $1 and wallet = $7 and symbol = $2
    ),
    gate as (
      select 1
      from client_positions
      where client_id = $1
        and wallet = $7
        and symbol = $2
        and shares - (select hold from reserved) + 0.0000001 >= $3
    )
    insert into orders (
      id, client_id, wallet, symbol, name, side, order_type, qty, limit_price,
      filled_qty, avg_fill, status, reason
    )
    select $4, $1, $7, $2, $5, 'sell', 'limit', $3, $6, 0, null, 'working', null
    where exists (select 1 from gate)
    returning ${ORDER_RETURNING}
    `,
    [input.clientId, input.symbol, input.qty, id, input.name, input.limitPrice, input.wallet],
  );
  return rows[0] ? mapOrder(rows[0]) : null;
}

function failed(reason: string, book: Book): PlaceResult {
  return { ok: false, reason, message: null, book };
}

export async function loadBook(
  clientId: string | null,
  viewer: Viewer,
  wallet: WalletKind = "demo",
): Promise<Book> {
  const sql = await getSql();
  const preferred = viewer.role === "client" ? viewer.clientId : clientId;
  return readBook(sql, preferred, true, viewer, wallet);
}

export async function openClient(name: string, viewer: Viewer): Promise<PlaceResult> {
  const sql = await getSql();
  const id = crypto.randomUUID();
  let created: ClientRow | undefined;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const code = `NL-${1000 + Math.floor(Math.random() * 9000)}`;
    try {
      const rows = await sql.query<ClientRow>(
        `
        insert into clients (id, code, name, status, cash)
        values ($1, $2, $3, 'active', $4)
        returning id, code, name, status, cash, created_at
        `,
        [id, code, name, STARTING_CASH],
      );
      created = rows[0];
      break;
    } catch (error) {
      if (!isUnique(error) || attempt === 5) throw error;
    }
  }
  if (!created) throw new Error("Could not open that account.");
  await ensureWallets(sql, created.id);
  const client = mapClient(created);
  return {
    ok: true,
    reason: null,
    message: `Opened ${client.code} for ${client.name}`,
    book: await readBook(sql, client.id, false, viewer),
  };
}

export async function setClientStatus(
  id: string,
  status: ClientStatus,
  viewer: Viewer,
): Promise<PlaceResult> {
  const sql = await getSql();
  const rows = await sql.query<ClientRow>(
    `
    update clients
    set status = $2
    where id = $1
    returning id, code, name, status, cash, created_at
    `,
    [id, status],
  );
  const book = await readBook(sql, id, false, viewer);
  if (!rows[0]) return failed("Unknown client.", book);
  const client = mapClient(rows[0]);
  return {
    ok: true,
    reason: null,
    message: status === "restricted" ? `Restricted ${client.code}` : `Reopened ${client.code}`,
    book,
  };
}

export async function placeOrder(
  input: {
    clientId: string;
    wallet: WalletKind;
    symbol: string;
    side: Side;
    orderType: OrderType;
    qty: number;
    limitPrice: number | null;
  },
  viewer: Viewer,
): Promise<PlaceResult> {
  const sql = await getSql();
  const wallet = input.wallet;
  // Demo fills update only the Demo book. They never write ledger_entries or wallet_balances.
  if (viewer.role === "client" && input.clientId !== viewer.clientId) {
    return failed("That account is not yours.", await readBook(sql, viewer.clientId, false, viewer, wallet));
  }
  if (viewer.role === "client" && viewer.clientId) {
    const { loadClientGate } = await import("@/lib/finance.server");
    const { assertFinancialAction } = await import("@/lib/account-permissions");
    const gate = await loadClientGate(viewer.clientId);
    try {
      assertFinancialAction(input.side === "sell" ? "close" : "trade", gate.verification, gate.account);
    } catch (error) {
      return failed(error instanceof Error ? error.message : "Trading is blocked.", await readBook(sql, viewer.clientId, false, viewer, wallet));
    }
  }
  const clientRows = await sql<ClientRow>`
    select id, code, name, status, cash, created_at
    from clients
    where id = ${input.clientId}
  `;
  const client = clientRows[0] ? mapClient(clientRows[0]) : null;
  if (!client) {
    return failed("Unknown client.", await readBook(sql, null, false, viewer, wallet));
  }
  await ensureWallets(sql, client.id);

  const symbol = input.symbol;
  let price: number | null = null;
  let name = symbol;
  try {
    const quote = await fetchQuote(symbol);
    price = quote.price;
    name = (quote.name || symbol).slice(0, 120);
  } catch {
    price = null;
  }

  if (client.status !== "active") {
    await insertOrder(sql, {
      clientId: client.id,
      wallet,
      symbol,
      name,
      side: input.side,
      orderType: input.orderType,
      qty: input.qty,
      limitPrice: input.limitPrice,
      status: "rejected",
      reason: "Account is restricted.",
      avgFill: null,
    });
    return failed("Account is restricted.", await readBook(sql, client.id, false, viewer, wallet));
  }

  if (price == null || !(price > 0)) {
    await insertOrder(sql, {
      clientId: client.id,
      wallet,
      symbol,
      name,
      side: input.side,
      orderType: input.orderType,
      qty: input.qty,
      limitPrice: input.limitPrice,
      status: "rejected",
      reason: "No live price for that symbol.",
      avgFill: null,
    });
    return failed("No live price for that symbol.", await readBook(sql, client.id, false, viewer, wallet));
  }

  const crossed =
    input.orderType === "market" ||
    (input.side === "buy"
      ? (input.limitPrice ?? 0) >= price
      : (input.limitPrice ?? 0) > 0 && (input.limitPrice ?? 0) <= price);

  if (crossed) {
    const filled =
      input.side === "buy"
        ? await takeBuy(sql, {
            clientId: client.id,
            wallet,
            symbol,
            name,
            orderType: input.orderType,
            qty: input.qty,
            price,
            limitPrice: input.orderType === "limit" ? input.limitPrice : null,
          })
        : await takeSell(sql, {
            clientId: client.id,
            wallet,
            symbol,
            name,
            orderType: input.orderType,
            qty: input.qty,
            price,
            limitPrice: input.orderType === "limit" ? input.limitPrice : null,
          });
    if (!filled) {
      const reason =
        input.side === "buy"
          ? "Not enough buying power after working buy orders."
          : "Not enough free shares after working sell orders.";
      await insertOrder(sql, {
        clientId: client.id,
        wallet,
        symbol,
        name,
        side: input.side,
        orderType: input.orderType,
        qty: input.qty,
        limitPrice: input.orderType === "limit" ? input.limitPrice : null,
        status: "rejected",
        reason,
        avgFill: null,
      });
      return failed(reason, await readBook(sql, client.id, false, viewer, wallet));
    }
    return {
      ok: true,
      reason: null,
      message: `${client.code} · ${wallet} · ${filledMessage(input.side, input.qty, symbol, price, input.orderType)}`,
      book: await readBook(sql, client.id, false, viewer, wallet),
    };
  }

  const limitPrice = input.limitPrice ?? 0;
  const resting = await restLimit(sql, {
    clientId: client.id,
    wallet,
    symbol,
    name,
    side: input.side,
    qty: input.qty,
    limitPrice,
  });
  if (!resting) {
    const reason =
      input.side === "buy"
        ? "Not enough buying power to rest that limit."
        : "Not enough free shares to rest that limit.";
    await insertOrder(sql, {
      clientId: client.id,
      wallet,
      symbol,
      name,
      side: input.side,
      orderType: "limit",
      qty: input.qty,
      limitPrice,
      status: "rejected",
      reason,
      avgFill: null,
    });
    return failed(reason, await readBook(sql, client.id, false, viewer, wallet));
  }

  return {
    ok: true,
    reason: null,
    message: `${client.code} · ${wallet} · Working ${input.side} ${input.qty} ${symbol} limit ${money(limitPrice)}`,
    book: await readBook(sql, client.id, false, viewer, wallet),
  };
}

export async function orderOwner(id: string): Promise<string | null> {
  const sql = await getSql();
  const rows = await sql<{ client_id: string }>`select client_id from orders where id = ${id}`;
  return rows[0]?.client_id ?? null;
}

export async function cancelOrder(
  id: string,
  viewClientId: string | null,
  viewer: Viewer,
): Promise<PlaceResult> {
  const sql = await getSql();
  const existing = await sql<{ client_id: string; wallet: string }>`
    select client_id, wallet from orders where id = ${id}
  `;
  const owner = existing[0]?.client_id ?? null;
  const wallet = asWallet(existing[0]?.wallet);
  if (viewer.role === "client" && owner !== viewer.clientId) {
    return failed("That order is not on your wallet.", await readBook(sql, viewer.clientId, false, viewer, wallet));
  }
  const rows = await sql.query<OrderRow>(
    `
    update orders
    set status = 'cancelled', reason = 'Cancelled', updated_at = now()
    where id = $1 and status = 'working'
    returning ${ORDER_RETURNING}
    `,
    [id],
  );
  const book = await readBook(
    sql,
    viewer.role === "client" ? viewer.clientId : (viewClientId ?? owner),
    false,
    viewer,
    wallet,
  );
  if (!rows[0]) return failed("That order is no longer working.", book);
  const order = mapOrder(rows[0]);
  const who = book.clients.find((client) => client.id === order.clientId);
  return {
    ok: true,
    reason: null,
    message: `Cancelled ${who?.code ?? "order"} ${order.side} ${order.qty} ${order.symbol}`,
    book,
  };
}

export async function listNotes(clientId: string): Promise<ClientNote[]> {
  const sql = await getSql();
  const rows = await sql<{
    id: string;
    client_id: string;
    author_id: string;
    author_name: string | null;
    body: string;
    created_at: Date | string;
  }>`
    select id, client_id, author_id, author_name, body, created_at
    from client_notes
    where client_id = ${clientId}
    order by created_at desc
    limit 30
  `;
  return rows.map((row) => ({
    id: row.id,
    clientId: row.client_id,
    authorId: row.author_id,
    authorName: row.author_name ?? "Staff",
    body: row.body,
    createdAt: stamp(row.created_at),
  }));
}

export async function addNote(
  clientId: string,
  authorId: string,
  authorName: string,
  body: string,
): Promise<ClientNote[]> {
  const sql = await getSql();
  await sql.query(
    `
    insert into client_notes (id, client_id, author_id, author_name, body)
    values ($1, $2, $3, $4, $5)
    `,
    [crypto.randomUUID(), clientId, authorId, authorName, body],
  );
  return listNotes(clientId);
}

export async function fundReal(
  clientId: string,
  amount: number,
  viewer: Viewer,
  wallet: WalletKind,
): Promise<PlaceResult> {
  const sql = await getSql();
  if (viewer.role === "client" && clientId !== viewer.clientId) {
    return failed("That account is not yours.", await readBook(sql, viewer.clientId, false, viewer, wallet));
  }
  await ensureWallets(sql, clientId);
  const rows = await sql.query<{ cash: number | string }>(
    `
    update wallets
    set cash = cash + $2
    where client_id = $1 and kind = 'real'
    returning cash
    `,
    [clientId, amount],
  );
  if (!rows[0]) return failed("No real wallet on that account.", await readBook(sql, clientId, false, viewer, wallet));
  await sql.query(
    `insert into deposits (id, client_id, amount, kind, status, wallet) values ($1, $2, $3, 'deposit', 'completed', 'real')`,
    [crypto.randomUUID(), clientId, amount],
  );
  return {
    ok: true,
    reason: null,
    message: `Credited ${money(amount)} to the real wallet.`,
    book: await readBook(sql, clientId, false, viewer, "real"),
  };
}

export async function withdrawReal(
  clientId: string,
  amount: number,
  viewer: Viewer,
): Promise<PlaceResult> {
  const sql = await getSql();
  if (viewer.role === "client" && clientId !== viewer.clientId) {
    return failed("That account is not yours.", await readBook(sql, viewer.clientId, false, viewer, "real"));
  }
  await ensureWallets(sql, clientId);
  const rows = await sql.query<{ cash: number | string }>(
    `
    update wallets
    set cash = cash - $2
    where client_id = $1 and kind = 'real' and cash + 0.0001 >= $2
    returning cash
    `,
    [clientId, amount],
  );
  if (!rows[0]) {
    return failed("Not enough cash in the real wallet.", await readBook(sql, clientId, false, viewer, "real"));
  }
  await sql.query(
    `insert into deposits (id, client_id, amount, kind, status, wallet) values ($1, $2, $3, 'withdrawal', 'completed', 'real')`,
    [crypto.randomUUID(), clientId, amount],
  );
  return {
    ok: true,
    reason: null,
    message: `Withdrew ${money(amount)} from the real wallet.`,
    book: await readBook(sql, clientId, false, viewer, "real"),
  };
}

export async function publishSignal(
  input: { symbol: string; name: string; side: Side; conviction: Conviction; note: string | null; ruleDirection?: string | null; rulePercent?: number | null; ruleIntervalMinutes?: number | null },
  viewer: Viewer,
  wallet: WalletKind,
): Promise<PlaceResult> {
  const sql = await getSql();
  await sql.query(
    `
    insert into signals (id, symbol, name, side, conviction, note, author_id, author_name, status, rule_direction, rule_percent, rule_interval_minutes)
    values ($1, $2, $3, $4, $5, $6, $7, $8, 'open', $9, $10, $11)
    `,
    [
      crypto.randomUUID(),
      input.symbol,
      input.name,
      input.side,
      input.conviction,
      input.note,
      viewer.userId,
      viewer.name,
      (input as any).ruleDirection ?? null,
      (input as any).rulePercent ?? null,
      (input as any).ruleIntervalMinutes ?? null,
    ],
  );
  return {
    ok: true,
    reason: null,
    message: `Signal posted: ${input.side} ${input.symbol}.`,
    book: await readBook(sql, viewer.clientId, false, viewer, wallet),
  };
}

export async function closeSignal(
  id: string,
  viewer: Viewer,
  wallet: WalletKind,
): Promise<PlaceResult> {
  const sql = await getSql();
  await sql.query(`update signals set status = 'closed' where id = $1`, [id]);
  return {
    ok: true,
    reason: null,
    message: "Signal closed.",
    book: await readBook(sql, viewer.clientId, false, viewer, wallet),
  };
}

import { getSql, withTransaction, type Sql } from "@/lib/db";
import {
  insufficientOpeningDepositMessage,
  openingDepositExceedsAvailable,
  parseOpeningDeposit,
} from "@/lib/opening-deposit";
import {
  asAccountStatus,
  asVerification,
  assertFinancialAction,
  type AccountStatus,
} from "@/lib/account-permissions";
import { localCurrencyFor, walletCurrencies } from "@/lib/currency";
import { convertAmount, makeLedgerRef } from "@/lib/ledger-ref";
import { getFxRate } from "@/lib/fx.server";
import { getMt5Adapter } from "@/lib/mt5-adapter";
import {
  DEMO_STARTING_BALANCE,
  assertDepositAutoTransferTarget,
  assertLiveMt5Account,
  assertRealAdminWallet,
  assertWithdrawalSource,
} from "@/lib/demo-isolation";
import { assertAllowedRealCurrency, assertMatchingTransferCurrency } from "@/lib/real-wallet";
import type { Viewer } from "@/lib/orders.types";
import { displayClientLedgerText } from "@/lib/client-balances";

export type WalletBalance = { currency: string; available: number; locked: number };
export type LedgerRow = {
  id: string;
  ref: string;
  category: string;
  currency: string;
  amount: number;
  status: string;
  counterparty: string | null;
  note: string | null;
  createdAt: string;
};

function num(value: unknown) {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function stamp(value: Date | string) {
  if (value instanceof Date) return value.toISOString();
  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : String(value);
}

function round(value: number) {
  return Math.round(value * 10000) / 10000;
}

async function clientProfile(sql: Sql, clientId: string) {
  const rows = await sql<{
    user_id: string | null;
    country: string | null;
    phone: string | null;
    phoneCountryCode: string | null;
    verification_status: string | null;
    account_status: string | null;
    status: string | null;
    referred_by: string | null;
    admin_user_id: string | null;
  }>`
    select c.user_id, u.country, u.phone, u."phoneCountryCode", c.verification_status, c.account_status, c.status,
           c.referred_by, rc.admin_user_id
    from clients c
    left join "user" u on u.id = c.user_id
    left join referrer_codes rc on rc.id = c.referrer_code_id
    where c.id = ${clientId}
  `;
  if (!rows[0]) throw new Error("Unknown client.");
  return rows[0];
}

export async function loadClientGate(clientId: string) {
  const sql = await getSql();
  const row = await clientProfile(sql, clientId);
  const account = asAccountStatus(row.account_status === "active" && row.status === "restricted" ? "restricted" : row.account_status);
  return {
    verification: asVerification(row.verification_status),
    account,
    adminUserId: row.admin_user_id ?? row.referred_by,
    country: row.country,
    phone: row.phone,
    phoneCountryCode: row.phoneCountryCode,
  };
}

export async function ensureFinance(clientId: string) {
  const sql = await getSql();
  const profile = await clientProfile(sql, clientId);
  const local = localCurrencyFor(profile.country, profile.phoneCountryCode, profile.phone);
  const localeKnown = Boolean(
    (profile.country ?? "").trim() || (profile.phoneCountryCode ?? "").trim() || (profile.phone ?? "").trim(),
  );
  await sql.query(
    `
    insert into customer_wallets (client_id, local_currency)
    values ($1, $2)
    on conflict (client_id) do update
      set local_currency = case
        when $3 then excluded.local_currency
        else customer_wallets.local_currency
      end
    `,
    [clientId, local, localeKnown],
  );
  for (const currency of walletCurrencies(local)) {
    await sql.query(
      `
      insert into wallet_balances (client_id, currency, available, locked)
      values ($1, $2, 0, 0)
      on conflict (client_id, currency) do nothing
      `,
      [clientId, currency],
    );
  }

  const existing = await sql<{ n: number | string }>`select count(*) as n from mt5_accounts where client_id = ${clientId}`;
  if (num(existing[0]?.n) === 0) {
    const realCash = await sql<{ cash: number | string }>`select cash from wallets where client_id = ${clientId} and kind = 'real'`;
    const demoBal = DEMO_STARTING_BALANCE;
    const realBal = num(realCash[0]?.cash);
    await sql.query(
      `
      insert into mt5_accounts (id, client_id, login, kind, leverage, currency, balance, equity)
      values
        ($1, $2, $3, 'demo', 100, 'USD', $4, $4),
        ($5, $2, $6, 'real', 100, 'USD', $7, $7)
      `,
      [
        crypto.randomUUID(),
        clientId,
        `D${Math.floor(100000 + Math.random() * 900000)}`,
        demoBal,
        crypto.randomUUID(),
        `R${Math.floor(100000 + Math.random() * 900000)}`,
        realBal,
      ],
    );
  }
}

export async function writeLedger(input: {
  clientId: string;
  category: string;
  currency: string;
  amount: number;
  status?: string;
  counterparty?: string | null;
  mt5AccountId?: string | null;
  note?: string | null;
  actorId?: string | null;
  actorName?: string | null;
  idempotencyKey?: string | null;
  ref?: string;
}) {
  const sql = await getSql();
  const ref = input.ref ?? makeLedgerRef();
  await sql.query(
    `
    insert into ledger_entries (
      id, ref, client_id, category, currency, amount, status, counterparty, mt5_account_id, note, actor_id, actor_name, idempotency_key
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
    `,
    [
      crypto.randomUUID(),
      ref,
      input.clientId,
      input.category,
      input.currency,
      input.amount,
      input.status ?? "completed",
      input.counterparty ?? null,
      input.mt5AccountId ?? null,
      input.note ?? null,
      input.actorId ?? null,
      input.actorName ?? null,
      input.idempotencyKey ?? null,
    ],
  );
  return ref;
}

export async function listWallet(clientId: string) {
  await ensureFinance(clientId);
  const sql = await getSql();
  const wallet = await sql<{ local_currency: string }>`select local_currency from customer_wallets where client_id = ${clientId}`;
  const rows = await sql<{ currency: string; available: number | string; locked: number | string }>`
    select currency, available, locked from wallet_balances where client_id = ${clientId} order by currency
  `;
  return {
    localCurrency: wallet[0]?.local_currency ?? "USD",
    balances: rows.map((row) => ({
      currency: row.currency,
      available: num(row.available),
      locked: num(row.locked),
    })),
  };
}

export async function listLedger(clientId: string, category?: string | null) {
  const sql = await getSql();
  const categoryAliases =
    category === "Client wallet transfer" || category === "Customer wallet transfer"
      ? ["Client wallet transfer", "Customer wallet transfer"]
      : category
        ? [category]
        : [];
  const rows = category
    ? await sql.query<{
        id: string;
        ref: string;
        category: string;
        currency: string;
        amount: number | string;
        status: string;
        counterparty: string | null;
        note: string | null;
        created_at: Date | string;
      }>(
        `
        select id, ref, category, currency, amount, status, counterparty, note, created_at
        from ledger_entries
        where client_id = $1 and (category = $2 or category = $3)
          and (
            mt5_account_id is null
            or mt5_account_id not in (select id from mt5_accounts where client_id = $1 and kind = 'demo')
          )
        order by created_at desc limit 80
      `,
        [clientId, categoryAliases[0] ?? category, categoryAliases[1] ?? categoryAliases[0] ?? category],
      )
    : await sql<{
        id: string;
        ref: string;
        category: string;
        currency: string;
        amount: number | string;
        status: string;
        counterparty: string | null;
        note: string | null;
        created_at: Date | string;
      }>`
        select id, ref, category, currency, amount, status, counterparty, note, created_at
        from ledger_entries
        where client_id = ${clientId}
          and (
            mt5_account_id is null
            or mt5_account_id not in (select id from mt5_accounts where client_id = ${clientId} and kind = 'demo')
          )
        order by created_at desc limit 80
      `;
  return rows.map((row) => ({
    id: row.id,
    ref: row.ref,
    category: displayClientLedgerText(row.category) ?? row.category,
    currency: row.currency,
    amount: num(row.amount),
    status: row.status,
    counterparty: row.counterparty,
    note: displayClientLedgerText(row.note),
    createdAt: stamp(row.created_at),
  }));
}

export async function listMt5Accounts(clientId: string) {
  await ensureFinance(clientId);
  const sql = await getSql();
  const rows = await sql<{
    id: string;
    login: string;
    kind: string;
    leverage: number | string;
    currency: string;
    balance: number | string;
    equity: number | string;
    status: string;
    created_at: Date | string;
  }>`
    select id, login, kind, leverage, currency, balance, equity, status, created_at
    from mt5_accounts where client_id = ${clientId} order by created_at
  `;
  return rows.map((row) => ({
    id: row.id,
    login: row.login,
    kind: row.kind,
    leverage: num(row.leverage),
    currency: row.currency,
    balance: num(row.balance),
    equity: num(row.equity),
    status: row.status,
    createdAt: stamp(row.created_at),
  }));
}

export async function createMt5Account(
  clientId: string,
  input: { kind: string; leverage: number; currency: string; openingDeposit?: unknown; idempotencyKey?: string | null },
) {
  const gate = await loadClientGate(clientId);
  assertFinancialAction("transfer", gate.verification, gate.account);
  await ensureFinance(clientId);
  const { clientCreatableMt5Kind } = await import("@/lib/demo-isolation");
  const kind = clientCreatableMt5Kind(input.kind);
  const leverage = [50, 100, 200, 500].includes(input.leverage) ? input.leverage : 100;
  const local = (await listWallet(clientId)).localCurrency;
  const currency = assertAllowedRealCurrency(input.currency || "USD", local);
  const openingDeposit = parseOpeningDeposit(input.openingDeposit ?? 0, currency);
  const idempotencyKey = String(input.idempotencyKey ?? "").trim().slice(0, 80) || null;

  if (idempotencyKey) {
    const existing = await readIntent(idempotencyKey);
    if (existing?.result) return listMt5Accounts(clientId);
  }

  if (openingDeposit <= 0) {
    const sql = await getSql();
    const id = crypto.randomUUID();
    const login = `R${Math.floor(100000 + Math.random() * 900000)}`;
    await sql.query(
      `
      insert into mt5_accounts (id, client_id, login, kind, leverage, currency, balance, equity)
      values ($1,$2,$3,$4,$5,$6,0,0)
      `,
      [id, clientId, login, kind, leverage, currency],
    );
    if (idempotencyKey) {
      await saveIntent(idempotencyKey, clientId, "create_mt5", "completed", { currency, openingDeposit: 0 }, { accountId: id });
    }
    return listMt5Accounts(clientId);
  }

  if (!idempotencyKey) throw new Error("Missing transfer key.");

  await withTransaction(async (sql) => {
    const claimed = await sql.query<{ id: string }>(
      `
      insert into transfer_intents (id, idempotency_key, client_id, kind, status, payload)
      values ($1,$2,$3,'create_mt5','pending',$4)
      on conflict (idempotency_key) do nothing
      returning id
      `,
      [crypto.randomUUID(), idempotencyKey, clientId, JSON.stringify({ currency, openingDeposit })],
    );
    if (!claimed[0]) {
      const prior = await sql<{ result: string | null; status: string }>`
        select result, status from transfer_intents where idempotency_key = ${idempotencyKey}
      `;
      if (prior[0]?.status === "completed") return;
      throw new Error("This account request is already being processed.");
    }

    const locked = await sql.query<{ available: number | string }>(
      `
      select available from wallet_balances
      where client_id = $1 and currency = $2
      for update
      `,
      [clientId, currency],
    );
    const available = num(locked[0]?.available);
    if (!locked[0] || openingDepositExceedsAvailable(openingDeposit, available)) {
      throw new Error(insufficientOpeningDepositMessage(currency));
    }

    const id = crypto.randomUUID();
    const login = `R${Math.floor(100000 + Math.random() * 900000)}`;
    await sql.query(
      `
      insert into mt5_accounts (id, client_id, login, kind, leverage, currency, balance, equity)
      values ($1,$2,$3,$4,$5,$6,$7,$7)
      `,
      [id, clientId, login, kind, leverage, currency, openingDeposit],
    );
    const debited = await sql.query<{ available: number | string }>(
      `
      update wallet_balances
      set available = available - $3
      where client_id = $1 and currency = $2 and available + 0.0001 >= $3
      returning available
      `,
      [clientId, currency, openingDeposit],
    );
    if (!debited[0]) throw new Error(insufficientOpeningDepositMessage(currency));

    const ref = makeLedgerRef();
    await sql.query(
      `
      insert into ledger_entries (
        id, ref, client_id, category, currency, amount, status, mt5_account_id, note, idempotency_key
      ) values ($1,$2,$3,'Transfer to MT5',$4,$5,'completed',$6,$7,$8)
      `,
      [crypto.randomUUID(), ref, clientId, currency, -openingDeposit, id, `To MT5 ${login}`, idempotencyKey],
    );
    await sql.query(
      `update transfer_intents set status = 'completed', result = $2 where idempotency_key = $1`,
      [idempotencyKey, JSON.stringify({ accountId: id, ref })],
    );
  });

  return listMt5Accounts(clientId);
}

async function lockFunds(clientId: string, currency: string, amount: number) {
  const sql = await getSql();
  const rows = await sql.query<{ available: number | string }>(
    `
    update wallet_balances
    set available = available - $3, locked = locked + $3
    where client_id = $1 and currency = $2 and available + 0.0001 >= $3
    returning available
    `,
    [clientId, currency, amount],
  );
  if (!rows[0]) throw new Error("Not enough available balance.");
}

async function unlockFunds(clientId: string, currency: string, amount: number) {
  const sql = await getSql();
  await sql.query(
    `
    update wallet_balances
    set available = available + $3, locked = greatest(locked - $3, 0)
    where client_id = $1 and currency = $2
    `,
    [clientId, currency, amount],
  );
}

async function consumeLocked(clientId: string, currency: string, amount: number) {
  const sql = await getSql();
  const rows = await sql.query<{ locked: number | string }>(
    `
    update wallet_balances
    set locked = locked - $3
    where client_id = $1 and currency = $2 and locked + 0.0001 >= $3
    returning locked
    `,
    [clientId, currency, amount],
  );
  if (!rows[0]) throw new Error("Locked funds are missing.");
}

export async function creditAvailable(clientId: string, currency: string, amount: number) {
  await ensureFinance(clientId);
  const sql = await getSql();
  await sql.query(
    `
    insert into wallet_balances (client_id, currency, available, locked)
    values ($1, $2, $3, 0)
    on conflict (client_id, currency) do update set available = wallet_balances.available + excluded.available
    `,
    [clientId, currency, amount],
  );
}

async function readIntent(key: string) {
  const sql = await getSql();
  const rows = await sql<{ status: string; result: string | null }>`
    select status, result from transfer_intents where idempotency_key = ${key}
  `;
  return rows[0] ?? null;
}

async function saveIntent(key: string, clientId: string, kind: string, status: string, payload: unknown, result?: unknown) {
  const sql = await getSql();
  await sql.query(
    `
    insert into transfer_intents (id, idempotency_key, client_id, kind, status, payload, result)
    values ($1,$2,$3,$4,$5,$6,$7)
    on conflict (idempotency_key) do update set status = excluded.status, result = excluded.result
    `,
    [crypto.randomUUID(), key, clientId, kind, status, JSON.stringify(payload), result ? JSON.stringify(result) : null],
  );
}

export async function previewConversion(from: string, to: string, amount: number) {
  const quote = await getFxRate(from, to);
  return {
    from: from.toUpperCase(),
    to: to.toUpperCase(),
    amount: round(amount),
    rate: quote.rate,
    destinationAmount: convertAmount(amount, quote.rate),
    source: quote.source,
  };
}

async function allowedCurrenciesFor(clientId: string) {
  await ensureFinance(clientId);
  const wallet = await listWallet(clientId);
  return wallet.localCurrency;
}

export async function convertCurrency(clientId: string, from: string, to: string, amount: number) {
  const gate = await loadClientGate(clientId);
  assertFinancialAction("transfer", gate.verification, gate.account);
  const local = await allowedCurrenciesFor(clientId);
  assertAllowedRealCurrency(from, local);
  assertAllowedRealCurrency(to, local);
  const preview = await previewConversion(from, to, amount);
  if (preview.from === preview.to) throw new Error("Choose two different currencies.");
  await lockFunds(clientId, preview.from, preview.amount);
  try {
    await consumeLocked(clientId, preview.from, preview.amount);
    await creditAvailable(clientId, preview.to, preview.destinationAmount);
    const ref = makeLedgerRef();
    await writeLedger({
      clientId,
      category: "Currency conversion",
      currency: preview.from,
      amount: -preview.amount,
      note: `Converted to ${preview.to} at ${preview.rate}`,
      ref: `${ref}-A`,
    });
    await writeLedger({
      clientId,
      category: "Currency conversion",
      currency: preview.to,
      amount: preview.destinationAmount,
      note: `Converted from ${preview.from} at ${preview.rate}`,
      ref: `${ref}-B`,
    });
    return { ...preview, ref };
  } catch (error) {
    await unlockFunds(clientId, preview.from, preview.amount);
    throw error;
  }
}

export async function transferWalletToMt5(input: {
  clientId: string;
  accountId: string;
  currency: string;
  amount: number;
  idempotencyKey: string;
}) {
  const existing = await readIntent(input.idempotencyKey);
  if (existing?.result) return JSON.parse(existing.result) as { ref: string; status: string };
  const prior = await (await getSql())<{ ref: string }>`
    select ref from ledger_entries where idempotency_key = ${input.idempotencyKey}
  `;
  if (prior[0]) return { ref: prior[0].ref, status: "completed" };
  const gate = await loadClientGate(input.clientId);
  assertFinancialAction("transfer", gate.verification, gate.account);
  const adapter = getMt5Adapter();
  const account = await adapter.getAccount(input.accountId);
  if (!account || account.clientId !== input.clientId) throw new Error("Choose one of your MT5 accounts.");
  assertLiveMt5Account(account, "Wallet to MT5");
  const local = await allowedCurrenciesFor(input.clientId);
  assertAllowedRealCurrency(input.currency, local);
  assertMatchingTransferCurrency(input.currency, account.currency);
  await saveIntent(input.idempotencyKey, input.clientId, "wallet_to_mt5", "pending", input);
  await lockFunds(input.clientId, input.currency.toUpperCase(), input.amount);
  try {
    await adapter.credit(input.accountId, input.amount);
    await consumeLocked(input.clientId, input.currency.toUpperCase(), input.amount);
    const ref = await writeLedger({
      clientId: input.clientId,
      category: "Transfer to MT5",
      currency: input.currency.toUpperCase(),
      amount: -input.amount,
      mt5AccountId: input.accountId,
      idempotencyKey: input.idempotencyKey,
      note: `To MT5 ${account.login}`,
    });
    const result = { ref, status: "completed" };
    await saveIntent(input.idempotencyKey, input.clientId, "wallet_to_mt5", "completed", input, result);
    return result;
  } catch (error) {
    await unlockFunds(input.clientId, input.currency.toUpperCase(), input.amount);
    await saveIntent(input.idempotencyKey, input.clientId, "wallet_to_mt5", "failed", input);
    throw error;
  }
}

export async function transferMt5ToWallet(input: {
  clientId: string;
  accountId: string;
  amount: number;
  idempotencyKey: string;
}) {
  const existing = await readIntent(input.idempotencyKey);
  if (existing?.result) return JSON.parse(existing.result) as { ref: string; status: string };
  const gate = await loadClientGate(input.clientId);
  assertFinancialAction("transfer", gate.verification, gate.account);
  const adapter = getMt5Adapter();
  const account = await adapter.getAccount(input.accountId);
  if (!account || account.clientId !== input.clientId) throw new Error("Choose one of your MT5 accounts.");
  assertLiveMt5Account(account, "MT5 to Wallet");
  const local = await allowedCurrenciesFor(input.clientId);
  assertAllowedRealCurrency(account.currency, local);
  await saveIntent(input.idempotencyKey, input.clientId, "mt5_to_wallet", "pending", input);
  await adapter.debit(input.accountId, input.amount);
  try {
    await creditAvailable(input.clientId, account.currency, input.amount);
    const ref = await writeLedger({
      clientId: input.clientId,
      category: "Transfer from MT5",
      currency: account.currency,
      amount: input.amount,
      mt5AccountId: input.accountId,
      idempotencyKey: input.idempotencyKey,
      note: `From MT5 ${account.login}`,
    });
    const result = { ref, status: "completed" };
    await saveIntent(input.idempotencyKey, input.clientId, "mt5_to_wallet", "completed", input, result);
    return result;
  } catch (error) {
    await adapter.credit(input.accountId, input.amount);
    throw error;
  }
}

export async function transferMt5ToMt5(input: {
  clientId: string;
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  idempotencyKey: string;
}) {
  const existing = await readIntent(input.idempotencyKey);
  if (existing?.result) return JSON.parse(existing.result) as { ref: string; status: string };
  if (input.fromAccountId === input.toAccountId) throw new Error("Choose two different MT5 accounts.");
  const gate = await loadClientGate(input.clientId);
  assertFinancialAction("transfer", gate.verification, gate.account);
  const adapter = getMt5Adapter();
  const from = await adapter.getAccount(input.fromAccountId);
  const to = await adapter.getAccount(input.toAccountId);
  if (!from || !to || from.clientId !== input.clientId || to.clientId !== input.clientId) {
    throw new Error("Both MT5 accounts must belong to you.");
  }
  assertLiveMt5Account(from, "MT5 to MT5 source");
  assertLiveMt5Account(to, "MT5 to MT5 destination");
  if (from.currency !== to.currency) throw new Error("MT5 transfers need matching currencies.");
  await adapter.debit(from.id, input.amount);
  try {
    await adapter.credit(to.id, input.amount);
    const ref = await writeLedger({
      clientId: input.clientId,
      category: "Transfer to MT5",
      currency: from.currency,
      amount: 0,
      mt5AccountId: to.id,
      idempotencyKey: input.idempotencyKey,
      note: `MT5 ${from.login} → ${to.login} ${input.amount}`,
    });
    const result = { ref, status: "completed" };
    await saveIntent(input.idempotencyKey, input.clientId, "mt5_to_mt5", "completed", input, result);
    return result;
  } catch (error) {
    await adapter.credit(from.id, input.amount);
    throw error;
  }
}

export async function findRecipient(query: string) {
  const sql = await getSql();
  const needle = query.trim().toLowerCase();
  const rows = await sql<{ client_id: string; name: string; email: string | null; username: string | null }>`
    select c.id as client_id, c.name, coalesce(c.email, u.email) as email, u.username
    from clients c
    left join "user" u on u.id = c.user_id
    where lower(coalesce(c.email, u.email, '')) = ${needle}
       or lower(coalesce(u.username, '')) = ${needle}
    limit 1
  `;
  return rows[0] ?? null;
}

export async function transferToCustomer(input: {
  clientId: string;
  recipient: string;
  currency: string;
  amount: number;
  idempotencyKey: string;
  sourceAccountId?: string | null;
}) {
  const existing = await readIntent(input.idempotencyKey);
  if (existing?.result) return JSON.parse(existing.result) as { ref: string; status: string };
  const gate = await loadClientGate(input.clientId);
  assertFinancialAction("transfer", gate.verification, gate.account);
  const recipient = await findRecipient(input.recipient);
  if (!recipient) throw new Error("No client matched that email or username.");
  if (recipient.client_id === input.clientId) throw new Error("Choose another client's wallet.");
  if (input.sourceAccountId) {
    const source = await getMt5Adapter().getAccount(input.sourceAccountId);
    if (!source || source.clientId !== input.clientId) throw new Error("Choose one of your MT5 accounts.");
    assertLiveMt5Account(source, "client-to-client transfer");
  }
  await ensureFinance(recipient.client_id);
  const local = await allowedCurrenciesFor(input.clientId);
  assertAllowedRealCurrency(input.currency, local);
  await ensureFinance(recipient.client_id);
  await lockFunds(input.clientId, input.currency.toUpperCase(), input.amount);
  try {
    await consumeLocked(input.clientId, input.currency.toUpperCase(), input.amount);
    await creditAvailable(recipient.client_id, input.currency.toUpperCase(), input.amount);
    const ref = makeLedgerRef();
    await writeLedger({
      clientId: input.clientId,
      category: "Client wallet transfer",
      currency: input.currency.toUpperCase(),
      amount: -input.amount,
      counterparty: recipient.email ?? recipient.username,
      idempotencyKey: input.idempotencyKey,
      ref: `${ref}-OUT`,
      note: "Client-to-client wallet transfer",
    });
    await writeLedger({
      clientId: recipient.client_id,
      category: "Client wallet transfer",
      currency: input.currency.toUpperCase(),
      amount: input.amount,
      counterparty: input.clientId,
      ref: `${ref}-IN`,
      note: "Client-to-client wallet transfer",
    });
    const result = { ref, status: "completed" };
    await saveIntent(input.idempotencyKey, input.clientId, "wallet_to_wallet", "completed", input, result);
    return result;
  } catch (error) {
    await unlockFunds(input.clientId, input.currency.toUpperCase(), input.amount);
    throw error;
  }
}

export async function paymentDetailsFor(clientId: string, currency: string) {
  const { clientCurrencyPaymentDetails } = await import("@/lib/deposit.server");
  return clientCurrencyPaymentDetails(clientId, currency);
}

export async function requestDeposit(input: {
  clientId: string;
  currency: string;
  amount: number;
  autoMt5Id?: string | null;
  paymentMethodId?: string | null;
  wallet?: string | null;
  idempotencyKey?: string | null;
}) {
  const { assertDepositWallet } = await import("@/lib/demo-isolation");
  assertDepositWallet(input.wallet);
  const { createClientDeposit, listPaymentMethods } = await import("@/lib/deposit.server");
  const methods = await listPaymentMethods(false);
  const paymentMethodId = input.paymentMethodId || methods[0]?.id;
  if (!paymentMethodId) throw new Error("Choose a payment method.");
  return createClientDeposit({ ...input, paymentMethodId });
}

export async function attachDepositProof(clientId: string, depositId: string, fileName: string, fileData: string) {
  const { attachDepositReceipt } = await import("@/lib/deposit.server");
  return attachDepositReceipt(clientId, depositId, fileName, fileData);
}

export async function confirmDeposit(input: {
  depositRef: string;
  amount: number;
  actor: Viewer;
  note?: string | null;
  eventId?: string | null;
}) {
  const { confirmClientDeposit } = await import("@/lib/deposit.server");
  return confirmClientDeposit({
    ...input,
    requireReceipt: !input.eventId,
  });
}

export async function rejectDeposit(depositRef: string, actor: Viewer, note: string) {
  const { rejectClientDeposit } = await import("@/lib/deposit.server");
  return rejectClientDeposit(depositRef, actor, note);
}

export async function requestWithdrawal(input: {
  clientId: string;
  currency: string;
  amount: number;
  destination: string;
  source?: string | null;
}) {
  assertWithdrawalSource(input.source);
  const gate = await loadClientGate(input.clientId);
  assertFinancialAction("withdraw", gate.verification, gate.account);
  const local = await allowedCurrenciesFor(input.clientId);
  assertAllowedRealCurrency(input.currency, local);
  await lockFunds(input.clientId, input.currency.toUpperCase(), input.amount);
  const sql = await getSql();
  const ref = makeLedgerRef();
  await sql.query(
    `
    insert into withdrawal_requests (id, ref, client_id, currency, amount, destination, status)
    values ($1,$2,$3,$4,$5,$6,'pending')
    `,
    [crypto.randomUUID(), ref, input.clientId, input.currency.toUpperCase(), input.amount, input.destination],
  );
  return { ref, status: "pending" };
}

export async function decideWithdrawal(input: {
  ref: string;
  actor: Viewer;
  approve: boolean;
  payoutRef?: string | null;
  note?: string | null;
}) {
  const sql = await getSql();
  const rows = await sql<{
    id: string;
    client_id: string;
    currency: string;
    amount: number | string;
    status: string;
    ref: string;
  }>`
    select id, client_id, currency, amount, status, ref from withdrawal_requests where ref = ${input.ref}
  `;
  const row = rows[0];
  if (!row || row.status !== "pending") throw new Error("That withdrawal is not pending.");
  await assertStaffScope(input.actor, row.client_id);
  if (input.approve) {
    if (!input.payoutRef?.trim()) throw new Error("Record the payout reference.");
    await consumeLocked(row.client_id, row.currency, num(row.amount));
    await writeLedger({
      clientId: row.client_id,
      category: "Withdrawal",
      currency: row.currency,
      amount: -num(row.amount),
      actorId: input.actor.userId,
      actorName: input.actor.name,
      note: input.payoutRef,
      ref: row.ref,
    });
    await sql.query(
      `
      update withdrawal_requests
      set status = 'approved', payout_ref = $2, decided_by = $3, decided_at = now(), decision_note = $4
      where id = $1
      `,
      [row.id, input.payoutRef, input.actor.userId, input.note ?? null],
    );
  } else {
    await unlockFunds(row.client_id, row.currency, num(row.amount));
    await sql.query(
      `
      update withdrawal_requests
      set status = 'rejected', decided_by = $2, decided_at = now(), decision_note = $3
      where id = $1
      `,
      [row.id, input.actor.userId, input.note ?? null],
    );
  }
  return { ok: true };
}

export async function submitVerification(clientId: string, docType: string, details: string, fileName: string | null, fileData: string | null) {
  const sql = await getSql();
  await sql.query(
    `
    insert into verification_submissions (id, client_id, doc_type, details, file_name, file_data)
    values ($1,$2,$3,$4,$5,$6)
    `,
    [crypto.randomUUID(), clientId, docType, details, fileName, fileData],
  );
  await sql.query(`update clients set verification_status = 'pending' where id = $1`, [clientId]);
  return { ok: true };
}

export async function decideVerification(input: {
  clientId: string;
  actor: Viewer;
  decision: "approved" | "rejected";
  note: string;
}) {
  await assertStaffScope(input.actor, input.clientId);
  const sql = await getSql();
  const latest = await sql<{ id: string }>`
    select id from verification_submissions where client_id = ${input.clientId} order by created_at desc limit 1
  `;
  await sql.query(`update clients set verification_status = $2 where id = $1`, [input.clientId, input.decision]);
  await sql.query(
    `
    insert into verification_decisions (id, client_id, submission_id, decision, note, actor_id, actor_name)
    values ($1,$2,$3,$4,$5,$6,$7)
    `,
    [crypto.randomUUID(), input.clientId, latest[0]?.id ?? null, input.decision, input.note, input.actor.userId, input.actor.name],
  );
  return { ok: true };
}

export async function setAccountStatus(clientId: string, actor: Viewer, status: AccountStatus) {
  await assertStaffScope(actor, clientId);
  const sql = await getSql();
  await sql.query(`update clients set account_status = $2, status = $3 where id = $1`, [
    clientId,
    status,
    status === "restricted" ? "restricted" : "active",
  ]);
  return { ok: true };
}

export async function adjustWalletBalance(input: {
  clientId: string;
  actor: Viewer;
  currency: string;
  amount: number;
  category: "Adjustment" | "Refund";
  note: string;
  wallet?: string | null;
}) {
  assertRealAdminWallet(input.wallet);
  await assertStaffScope(input.actor, input.clientId);
  const local = await allowedCurrenciesFor(input.clientId);
  assertAllowedRealCurrency(input.currency, local);
  if (input.amount === 0) throw new Error("Enter a non-zero amount.");
  if (input.amount > 0) await creditAvailable(input.clientId, input.currency.toUpperCase(), input.amount);
  else {
    const sql = await getSql();
    const rows = await sql.query<{ available: number | string }>(
      `
      update wallet_balances
      set available = available + $3
      where client_id = $1 and currency = $2 and available + $3 >= -0.0001
      returning available
      `,
      [input.clientId, input.currency.toUpperCase(), input.amount],
    );
    if (!rows[0]) throw new Error("Adjustment would take the wallet below zero.");
  }
  const ref = await writeLedger({
    clientId: input.clientId,
    category: input.category,
    currency: input.currency.toUpperCase(),
    amount: input.amount,
    actorId: input.actor.userId,
    actorName: input.actor.name,
    note: input.note,
  });
  return { ref };
}

export async function savePaymentAccount(
  actor: Viewer,
  input: { currency: string; label: string; details: string; asDefault?: boolean; adminUserId?: string | null },
) {
  if (actor.role !== "admin" && actor.role !== "technician") throw new Error("Admin or TwinkleTechnician only.");
  const sql = await getSql();
  let adminId: string | null = actor.userId;
  if (actor.role === "technician") {
    if (input.asDefault) adminId = null;
    else if (input.adminUserId) {
      const admin = await sql<{ user_id: string }>`select user_id from staff where user_id = ${input.adminUserId} and role = 'admin'`;
      if (!admin[0]) throw new Error("Unknown Admin.");
      adminId = input.adminUserId;
    }
  }
  if (actor.role === "admin" && input.asDefault) throw new Error("Only TwinkleTechnician can set the default payment account.");
  if (actor.role === "admin" && input.adminUserId && input.adminUserId !== actor.userId) {
    throw new Error("Admins can only save their own payment account.");
  }
  await sql.query(
    `insert into payment_accounts (id, admin_user_id, currency, label, details) values ($1,$2,$3,$4,$5)`,
    [crypto.randomUUID(), adminId, input.currency.toUpperCase(), input.label, input.details],
  );
  return { ok: true };
}

export async function listPaymentAccounts(actor: Viewer, adminUserId?: string | null) {
  if (actor.role !== "admin" && actor.role !== "technician") throw new Error("Admin or TwinkleTechnician only.");
  const sql = await getSql();
  if (actor.role === "admin") {
    return sql<{ id: string; admin_user_id: string | null; currency: string; label: string; details: string }>`
      select id, admin_user_id, currency, label, details from payment_accounts
      where admin_user_id = ${actor.userId}
      order by created_at desc
    `;
  }
  if (adminUserId) {
    return sql<{ id: string; admin_user_id: string | null; currency: string; label: string; details: string }>`
      select id, admin_user_id, currency, label, details from payment_accounts
      where admin_user_id = ${adminUserId}
      order by created_at desc
    `;
  }
  return sql<{ id: string; admin_user_id: string | null; currency: string; label: string; details: string }>`
    select id, admin_user_id, currency, label, details from payment_accounts
    order by created_at desc
  `;
}

export async function loadManagedCustomerFinance(viewer: Viewer, clientId: string) {
  const { assertCanManageClient, getManagedClient } = await import("@/lib/admin-clients.server");
  await assertCanManageClient(viewer, clientId);
  await ensureFinance(clientId);
  const sql = await getSql();
  const { listStaffClientDeposits } = await import("@/lib/deposit.server");
  const depositViews = await listStaffClientDeposits(viewer, clientId);
  const depositRows = depositViews.map((row) => ({
    id: row.id,
    ref: row.ref,
    currency: row.currency,
    amount: row.amount,
    status: row.status,
    proof_name: row.proofName,
    proof_url: row.proofUrl,
  }));
  const withdrawalRows = await sql.query<{
    id: string;
    ref: string;
    currency: string;
    amount: number | string;
    status: string;
    destination: string | null;
  }>(
    `select id, ref, currency, amount, status, destination from withdrawal_requests where client_id = $1 order by created_at desc limit 40`,
    [clientId],
  );
  const deposits = depositRows.map((row) => ({
    id: row.id,
    ref: row.ref,
    currency: row.currency,
    amount: num(row.amount),
    status: row.status,
    proof_name: row.proof_name,
    proof_url: row.proof_url,
  }));
  const withdrawals = withdrawalRows.map((row) => ({
    id: row.id,
    ref: row.ref,
    currency: row.currency,
    amount: num(row.amount),
    status: row.status,
    destination: row.destination,
  }));
  const tickets = await sql<{ id: string; subject: string; status: string; created_at: Date | string; client_id: string }>`
    select id, subject, status, created_at, client_id from support_tickets
    where client_id = ${clientId} order by created_at desc
  `;
  return {
    client: await getManagedClient(viewer, clientId),
    gate: await loadClientGate(clientId),
    wallet: await listWallet(clientId),
    ledger: await listLedger(clientId),
    deposits,
    withdrawals,
    tickets: tickets.map((ticket) => ({
      id: ticket.id,
      subject: ticket.subject,
      status: ticket.status,
      client_id: ticket.client_id,
    })),
    history: (await verificationHistory(clientId)).map((row) => ({
      decision: row.decision,
      note: row.note,
      actor_name: row.actor_name,
      created_at: stamp(row.created_at),
    })),
  };
}

export async function createTicket(clientId: string, viewer: Viewer, subject: string, body: string) {
  const sql = await getSql();
  const id = crypto.randomUUID();
  await sql.query(`insert into support_tickets (id, client_id, subject) values ($1,$2,$3)`, [id, clientId, subject]);
  await sql.query(
    `insert into support_messages (id, ticket_id, author_id, author_name, body) values ($1,$2,$3,$4,$5)`,
    [crypto.randomUUID(), id, viewer.userId, viewer.name, body],
  );
  return { id };
}

export async function replyTicket(ticketId: string, viewer: Viewer, body: string) {
  const sql = await getSql();
  const ticket = await sql<{ client_id: string }>`select client_id from support_tickets where id = ${ticketId}`;
  if (!ticket[0]) throw new Error("Unknown ticket.");
  if (viewer.role === "client" && viewer.clientId !== ticket[0].client_id) throw new Error("That ticket is not yours.");
  if (viewer.role !== "client") await assertStaffScope(viewer, ticket[0].client_id);
  await sql.query(
    `insert into support_messages (id, ticket_id, author_id, author_name, body) values ($1,$2,$3,$4,$5)`,
    [crypto.randomUUID(), ticketId, viewer.userId, viewer.name, body],
  );
  return { ok: true };
}

export async function listTickets(viewer: Viewer) {
  const sql = await getSql();
  if (viewer.role === "client" && viewer.clientId) {
    return sql<{ id: string; subject: string; status: string; created_at: Date | string; client_id: string }>`
      select id, subject, status, created_at, client_id from support_tickets
      where client_id = ${viewer.clientId} order by created_at desc
    `;
  }
  if (viewer.role === "technician") {
    return sql<{ id: string; subject: string; status: string; created_at: Date | string; client_id: string }>`
      select id, subject, status, created_at, client_id from support_tickets order by created_at desc
    `;
  }
  if (viewer.role === "admin") {
    return sql.query<{ id: string; subject: string; status: string; created_at: Date | string; client_id: string }>(
      `
      select t.id, t.subject, t.status, t.created_at, t.client_id
      from support_tickets t
      join clients c on c.id = t.client_id
      left join referrer_codes rc on rc.id = c.referrer_code_id
      where c.referred_by = $1 or rc.admin_user_id = $1
      order by t.created_at desc
      `,
      [viewer.userId],
    );
  }
  return [];
}

export async function listTicketMessages(ticketId: string, viewer: Viewer) {
  const sql = await getSql();
  const ticket = await sql<{ client_id: string }>`select client_id from support_tickets where id = ${ticketId}`;
  if (!ticket[0]) throw new Error("Unknown ticket.");
  if (viewer.role === "client" && viewer.clientId !== ticket[0].client_id) throw new Error("That ticket is not yours.");
  if (viewer.role !== "client") await assertStaffScope(viewer, ticket[0].client_id);
  return sql<{ id: string; author_name: string; body: string; created_at: Date | string }>`
    select id, author_name, body, created_at from support_messages where ticket_id = ${ticketId} order by created_at
  `;
}

export async function listPendingDeposits(viewer: Viewer) {
  const { listStaffDeposits } = await import("@/lib/deposit.server");
  return listStaffDeposits(viewer);
}

export async function listPendingWithdrawals(viewer: Viewer) {
  return listScoped(viewer, "withdrawal_requests");
}

async function listScoped(viewer: Viewer, table: "deposit_requests" | "withdrawal_requests") {
  const sql = await getSql();
  if (viewer.role === "technician") {
    return sql.query(`select * from ${table} order by created_at desc limit 80`);
  }
  if (viewer.role !== "admin") throw new Error("Staff only.");
  return sql.query(
    `
    select r.* from ${table} r
    join clients c on c.id = r.client_id
    left join referrer_codes rc on rc.id = c.referrer_code_id
    where c.referred_by = $1 or rc.admin_user_id = $1
    order by r.created_at desc
    limit 80
    `,
    [viewer.userId],
  );
}

export async function listVerificationQueue(viewer: Viewer) {
  const sql = await getSql();
  if (viewer.role === "technician") {
    return sql`
      select s.id, s.client_id, c.name, s.doc_type, s.details, s.created_at, c.verification_status
      from verification_submissions s join clients c on c.id = s.client_id
      order by s.created_at desc limit 80
    `;
  }
  if (viewer.role !== "admin") throw new Error("Staff only.");
  return sql.query(
    `
    select s.id, s.client_id, c.name, s.doc_type, s.details, s.created_at, c.verification_status
    from verification_submissions s
    join clients c on c.id = s.client_id
    left join referrer_codes rc on rc.id = c.referrer_code_id
    where c.referred_by = $1 or rc.admin_user_id = $1
    order by s.created_at desc
    `,
    [viewer.userId],
  );
}

export async function verificationHistory(clientId: string) {
  const sql = await getSql();
  return sql<{ decision: string; note: string | null; actor_name: string; created_at: Date | string }>`
    select decision, note, actor_name, created_at
    from verification_decisions where client_id = ${clientId}
    order by created_at desc
  `;
}

async function assertStaffScope(actor: Viewer, clientId: string) {
  if (actor.role === "technician") return;
  if (actor.role !== "admin") throw new Error("Staff only.");
  const sql = await getSql();
  const rows = await sql.query(
    `
    select 1 from clients c
    left join referrer_codes rc on rc.id = c.referrer_code_id
    where c.id = $1 and (c.referred_by = $2 or rc.admin_user_id = $2)
    `,
    [clientId, actor.userId],
  );
  if (!rows[0]) throw new Error("You can only manage Clients who used your Admin referrer code.");
}

export async function listTradingHistory(clientId: string, options?: { wallet?: "demo" | "real" | "all" }) {
  const sql = await getSql();
  const wallet = options?.wallet ?? "all";
  const rows = await sql<{
    id: string;
    symbol: string;
    side: string;
    qty: number | string;
    price: number | string;
    created_at: Date | string;
    wallet: string | null;
  }>`
    select id, symbol, side, qty, price, created_at, wallet
    from fills where client_id = ${clientId}
    order by created_at desc limit 60
  `;
  return rows
    .map((row) => ({
      id: row.id,
      symbol: row.symbol,
      side: row.side,
      qty: num(row.qty),
      price: num(row.price),
      wallet: row.wallet === "real" ? ("real" as const) : ("demo" as const),
      createdAt: stamp(row.created_at),
    }))
    .filter((row) => wallet === "all" || row.wallet === wallet);
}

export async function resetDemoBalance(clientId: string) {
  await ensureFinance(clientId);
  const sql = await getSql();
  await sql.query(
    `
    insert into wallets (client_id, kind, cash)
    values ($1, 'demo', $2)
    on conflict (client_id, kind) do update set cash = excluded.cash
    `,
    [clientId, DEMO_STARTING_BALANCE],
  );
  await sql.query(
    `
    update mt5_accounts
    set balance = $2, equity = $2
    where client_id = $1 and kind = 'demo'
    `,
    [clientId, DEMO_STARTING_BALANCE],
  );
  await sql.query(`delete from client_positions where client_id = $1 and wallet = 'demo'`, [clientId]);
  await sql.query(
    `
    update orders
    set status = 'cancelled', reason = 'Demo balance reset', updated_at = now()
    where client_id = $1 and wallet = 'demo' and status = 'working'
    `,
    [clientId],
  );
  return {
    demoBalance: DEMO_STARTING_BALANCE,
    accounts: await listMt5Accounts(clientId),
  };
}

export async function tradeMt5FromSignal(input: {
  clientId: string;
  accountId: string;
  symbol: string;
  side: "buy" | "sell";
  qty: number;
}) {
  const gate = await loadClientGate(input.clientId);
  assertFinancialAction(input.side === "sell" ? "close" : "trade", gate.verification, gate.account);
  const adapter = getMt5Adapter();
  const account = await adapter.getAccount(input.accountId);
  if (!account || account.clientId !== input.clientId) throw new Error("Choose one of your MT5 accounts.");
  if (account.kind === "demo") throw new Error("Demo signal trades stay on the Demo book.");
  assertLiveMt5Account(account, "signal trade");
  const local = await allowedCurrenciesFor(input.clientId);
  assertAllowedRealCurrency(account.currency, local);

  const { fetchQuote } = await import("@/lib/market.server");
  const quote = await fetchQuote(input.symbol);
  if (!(quote.price > 0)) throw new Error("No live price for that symbol.");
  const notional = Math.round(input.qty * quote.price * 10000) / 10000;
  const sql = await getSql();
  const position = await sql<{ shares: number | string; avg_price: number | string; name: string }>`
    select shares, avg_price, name from mt5_positions
    where account_id = ${account.id} and symbol = ${input.symbol}
  `;

  if (input.side === "buy") {
    await adapter.debit(account.id, notional);
    const prevShares = num(position[0]?.shares);
    const prevAvg = num(position[0]?.avg_price);
    const nextShares = prevShares + input.qty;
    const nextAvg = nextShares > 0 ? (prevShares * prevAvg + input.qty * quote.price) / nextShares : quote.price;
    await sql.query(
      `
      insert into mt5_positions (account_id, client_id, symbol, name, shares, avg_price)
      values ($1,$2,$3,$4,$5,$6)
      on conflict (account_id, symbol) do update set shares = $5, avg_price = $6, name = $4
      `,
      [account.id, input.clientId, input.symbol, (quote.name || input.symbol).slice(0, 120), nextShares, nextAvg],
    );
  } else {
    const prevShares = num(position[0]?.shares);
    if (prevShares + 0.0000001 < input.qty) throw new Error("Not enough free shares on that trading account.");
    await adapter.credit(account.id, notional);
    const nextShares = prevShares - input.qty;
    if (nextShares <= 0.0000001) {
      await sql.query(`delete from mt5_positions where account_id = $1 and symbol = $2`, [account.id, input.symbol]);
    } else {
      await sql.query(
        `update mt5_positions set shares = $3 where account_id = $1 and symbol = $2`,
        [account.id, input.symbol, nextShares],
      );
    }
  }

  const orderId = crypto.randomUUID();
  await sql.query(
    `
    insert into orders (id, client_id, wallet, symbol, name, side, order_type, qty, filled_qty, avg_fill, status)
    values ($1,$2,'real',$3,$4,$5,'market',$6,$6,$7,'filled')
    `,
    [orderId, input.clientId, input.symbol, (quote.name || input.symbol).slice(0, 120), input.side, input.qty, quote.price],
  );
  await sql.query(
    `
    insert into fills (id, order_id, client_id, symbol, side, qty, price, wallet)
    values ($1,$2,$3,$4,$5,$6,$7,'real')
    `,
    [crypto.randomUUID(), orderId, input.clientId, input.symbol, input.side, input.qty, quote.price],
  );

  return {
    ok: true as const,
    message: `${input.side} ${input.qty} ${input.symbol} on ${account.login} · ${account.currency}`,
    account: await adapter.getAccount(account.id),
    wallet: "real" as const,
  };
}

export async function followClientSignalTrade(input: {
  clientId: string;
  viewer: Viewer;
  wallet: "demo" | "real";
  accountId?: string;
  symbol: string;
  side: "buy" | "sell";
  qty: number;
}) {
  if (input.wallet === "demo") {
    const { placeOrder } = await import("@/lib/orders.server");
    const result = await placeOrder(
      {
        clientId: input.clientId,
        wallet: "demo",
        symbol: input.symbol,
        side: input.side,
        orderType: "market",
        qty: input.qty,
        limitPrice: null,
      },
      input.viewer,
    );
    if (!result.ok) throw new Error(result.reason || result.message || "Could not place that Demo trade.");
    return {
      ok: true as const,
      message: result.message ?? `Demo · ${input.side} ${input.qty} ${input.symbol}`,
      wallet: "demo" as const,
    };
  }
  if (!input.accountId) throw new Error("Choose one of your MT5 accounts.");
  return tradeMt5FromSignal({
    clientId: input.clientId,
    accountId: input.accountId,
    symbol: input.symbol,
    side: input.side,
    qty: input.qty,
  });
}

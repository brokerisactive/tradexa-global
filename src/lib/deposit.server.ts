import { getSql } from "@/lib/db";
import { assertFinancialAction } from "@/lib/account-permissions";
import { assertAllowedRealCurrency } from "@/lib/real-wallet";
import { assertDepositWallet } from "@/lib/demo-isolation";
import { makeLedgerRef } from "@/lib/ledger-ref";
import type { Viewer } from "@/lib/orders.types";
import {
  creditAvailable,
  ensureFinance,
  listWallet,
  loadClientGate,
  writeLedger,
} from "@/lib/finance.server";
import {
  assertReceiptUploadAllowed,
  assertStaffConfirmAllowed,
  creditDepositOnce,
  depositStatusLabel,
  isOpenDepositStatus,
  normalizeDepositStatus,
  planDepositWindow,
  resolvePaymentDetails,
  shouldExpireDeposit,
  staffCanAccessClient,
  startWindowOnDetailsAttached,
} from "@/lib/deposit-flow";
import { appOrigin, depositRequestEmailHtml, sendDepositEmail } from "@/lib/deposit-mail.server";

function num(value: unknown) {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function stamp(value: Date | string | null | undefined) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : String(value);
}

function nowDate() {
  return new Date();
}

export type PaymentMethod = {
  id: string;
  name: string;
  active: boolean;
  sortOrder: number;
};

export type DepositView = {
  id: string;
  ref: string;
  clientId: string;
  clientName: string;
  currency: string;
  amount: number;
  status: string;
  statusLabel: string;
  paymentMethodId: string | null;
  paymentMethodName: string | null;
  paymentLabel: string | null;
  paymentDetails: string | null;
  paymentWindowStartedAt: string | null;
  expiresAt: string | null;
  receiptUploadedAt: string | null;
  proofName: string | null;
  proofData: string | null;
  decisionNote: string | null;
  createdAt: string;
  serverNow: string;
};

type DepositRow = {
  id: string;
  ref: string;
  client_id: string;
  client_name?: string | null;
  currency: string;
  amount: number | string;
  status: string;
  payment_method_id: string | null;
  payment_method_name: string | null;
  payment_label: string | null;
  payment_details: string | null;
  payment_window_started_at: Date | string | null;
  expires_at: Date | string | null;
  receipt_uploaded_at: Date | string | null;
  proof_name: string | null;
  proof_data: string | null;
  decision_note: string | null;
  created_at: Date | string;
  auto_mt5_id?: string | null;
};

async function clientOwnership(clientId: string) {
  const sql = await getSql();
  const rows = await sql<{
    name: string;
    email: string | null;
    user_id: string | null;
    referred_by: string | null;
    admin_user_id: string | null;
  }>`
    select c.name, coalesce(c.email, u.email) as email, c.user_id, c.referred_by, rc.admin_user_id
    from clients c
    left join "user" u on u.id = c.user_id
    left join referrer_codes rc on rc.id = c.referrer_code_id
    where c.id = ${clientId}
  `;
  if (!rows[0]) throw new Error("Unknown Client.");
  return rows[0];
}

export async function assertStaffScope(actor: Viewer, clientId: string) {
  const owner = await clientOwnership(clientId);
  if (
    !staffCanAccessClient({
      role: actor.role,
      staffUserId: actor.userId,
      clientAdminUserId: owner.admin_user_id,
      referredBy: owner.referred_by,
    })
  ) {
    throw new Error("You can only manage Clients who used your Admin referrer code.");
  }
  return owner;
}

async function expireDueDeposits(clientId?: string) {
  const sql = await getSql();
  const now = nowDate().toISOString();
  if (clientId) {
    await sql.query(
      `
      update deposit_requests
      set status = 'expired'
      where client_id = $1
        and status in ('awaiting_payment', 'pending')
        and expires_at is not null
        and expires_at <= $2::timestamptz
        and proof_data is null
      `,
      [clientId, now],
    );
    return;
  }
  await sql.query(
    `
    update deposit_requests
    set status = 'expired'
    where status in ('awaiting_payment', 'pending')
      and expires_at is not null
      and expires_at <= $1::timestamptz
      and proof_data is null
    `,
    [now],
  );
}

function toView(row: DepositRow, serverNow: Date): DepositView {
  const status = shouldExpireDeposit({
    status: row.status,
    expiresAt: row.expires_at,
    now: serverNow,
  })
    ? "expired"
    : normalizeDepositStatus(row.status);
  return {
    id: row.id,
    ref: row.ref,
    clientId: row.client_id,
    clientName: row.client_name ?? "",
    currency: row.currency,
    amount: num(row.amount),
    status,
    statusLabel: depositStatusLabel(status),
    paymentMethodId: row.payment_method_id,
    paymentMethodName: row.payment_method_name,
    paymentLabel: row.payment_label,
    paymentDetails: row.payment_details,
    paymentWindowStartedAt: stamp(row.payment_window_started_at),
    expiresAt: stamp(row.expires_at),
    receiptUploadedAt: stamp(row.receipt_uploaded_at),
    proofName: row.proof_name,
    proofData: row.proof_data,
    decisionNote: row.decision_note,
    createdAt: stamp(row.created_at) ?? serverNow.toISOString(),
    serverNow: serverNow.toISOString(),
  };
}

async function loadDeposit(idOrRef: string) {
  const sql = await getSql();
  const rows = await sql<DepositRow>`
    select d.*, c.name as client_name
    from deposit_requests d
    join clients c on c.id = d.client_id
    where d.id = ${idOrRef} or d.ref = ${idOrRef}
    limit 1
  `;
  return rows[0] ?? null;
}

export async function listPaymentMethods(includeInactive = false) {
  const sql = await getSql();
  const rows = includeInactive
    ? await sql<{ id: string; name: string; active: boolean; sort_order: number | string }>`
        select id, name, active, sort_order from payment_methods order by sort_order, name
      `
    : await sql<{ id: string; name: string; active: boolean; sort_order: number | string }>`
        select id, name, active, sort_order from payment_methods where active = true order by sort_order, name
      `;
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    active: Boolean(row.active),
    sortOrder: num(row.sort_order),
  }));
}

export async function savePaymentMethod(
  actor: Viewer,
  input: { id?: string | null; name: string; active?: boolean },
) {
  if (actor.role !== "admin" && actor.role !== "technician") {
    throw new Error("Admin or TwinkleTechnician only.");
  }
  const name = input.name.trim();
  if (name.length < 2) throw new Error("Enter a payment method name.");
  const sql = await getSql();
  if (input.id) {
    await sql.query(`update payment_methods set name = $2, active = $3 where id = $1`, [
      input.id,
      name,
      input.active !== false,
    ]);
    return listPaymentMethods(true);
  }
  const id = crypto.randomUUID();
  await sql.query(
    `insert into payment_methods (id, name, active, sort_order) values ($1,$2,true,100)`,
    [id, name],
  );
  return listPaymentMethods(true);
}

async function clientPaymentRows(clientId: string) {
  const sql = await getSql();
  return sql<{
    id: string;
    currency: string | null;
    method_id: string | null;
    label: string;
    details: string;
  }>`
    select id, currency, method_id, label, details
    from client_payment_details
    where client_id = ${clientId}
    order by updated_at desc
  `;
}

export async function resolveClientPaymentDetails(clientId: string, currency: string, methodId: string) {
  const rows = (await clientPaymentRows(clientId)).map((row) => ({
    currency: row.currency,
    methodId: row.method_id,
    label: row.label,
    details: row.details,
  }));
  const matched = resolvePaymentDetails(rows, currency, methodId);
  if (matched?.details?.trim()) {
    return { label: matched.label, details: matched.details, currency: currency.toUpperCase() };
  }

  const gate = await loadClientGate(clientId);
  const sql = await getSql();
  if (gate.adminUserId) {
    const own = await sql<{ label: string; details: string; currency: string }>`
      select label, details, currency from payment_accounts
      where admin_user_id = ${gate.adminUserId}
        and currency = ${currency.toUpperCase()}
        and (method_id is null or method_id = ${methodId})
      order by case when method_id = ${methodId} then 0 else 1 end, created_at desc
      limit 1
    `;
    if (own[0]?.details?.trim()) return own[0];
  }
  const fallback = await sql<{ label: string; details: string; currency: string }>`
    select label, details, currency from payment_accounts
    where admin_user_id is null
      and currency = ${currency.toUpperCase()}
      and (method_id is null or method_id = ${methodId})
    order by case when method_id = ${methodId} then 0 else 1 end, created_at desc
    limit 1
  `;
  if (fallback[0]?.details?.trim()) return fallback[0];
  return null;
}

export async function saveClientPaymentDetails(
  actor: Viewer,
  input: {
    clientId: string;
    currency?: string | null;
    methodId?: string | null;
    label: string;
    details: string;
  },
) {
  await assertStaffScope(actor, input.clientId);
  const label = input.label.trim();
  const details = input.details.trim();
  if (label.length < 2 || details.length < 4) throw new Error("Enter the payment account label and details.");
  const sql = await getSql();
  const currency = input.currency ? input.currency.toUpperCase() : null;
  const methodId = input.methodId || null;
  const existing = await sql<{ id: string }>`
    select id from client_payment_details
    where client_id = ${input.clientId}
      and coalesce(currency, '') = ${currency ?? ""}
      and coalesce(method_id, '') = ${methodId ?? ""}
    limit 1
  `;
  if (existing[0]) {
    await sql.query(
      `update client_payment_details set label = $2, details = $3, set_by_user_id = $4, updated_at = now() where id = $1`,
      [existing[0].id, label, details, actor.userId],
    );
  } else {
    await sql.query(
      `
      insert into client_payment_details (id, client_id, currency, method_id, label, details, set_by_user_id)
      values ($1,$2,$3,$4,$5,$6,$7)
      `,
      [crypto.randomUUID(), input.clientId, currency, methodId, label, details, actor.userId],
    );
  }
  return { ok: true };
}

export async function listClientPaymentDetails(actor: Viewer, clientId: string) {
  await assertStaffScope(actor, clientId);
  return clientPaymentRows(clientId);
}

async function notifyUser(input: {
  userId: string | null | undefined;
  kind: string;
  title: string;
  body: string;
  href: string;
  depositId: string;
}) {
  if (!input.userId) return;
  const sql = await getSql();
  await sql.query(
    `
    insert into app_notifications (id, recipient_user_id, kind, title, body, href, deposit_id)
    values ($1,$2,$3,$4,$5,$6,$7)
    `,
    [crypto.randomUUID(), input.userId, input.kind, input.title, input.body, input.href, input.depositId],
  );
}

async function staffRecipients(clientId: string) {
  const owner = await clientOwnership(clientId);
  const sql = await getSql();
  const technicians = await sql<{ user_id: string; email: string | null }>`
    select user_id, email from staff where role = 'technician'
  `;
  const adminId = owner.admin_user_id ?? owner.referred_by;
  const admin = adminId
    ? await sql<{ user_id: string; email: string | null }>`
        select user_id, email from staff where user_id = ${adminId} and role = 'admin'
      `
    : [];
  const seen = new Set<string>();
  const recipients: Array<{ userId: string; email: string | null }> = [];
  for (const row of [...admin, ...technicians]) {
    if (seen.has(row.user_id)) continue;
    seen.add(row.user_id);
    recipients.push({ userId: row.user_id, email: row.email });
  }
  return { owner, recipients };
}

async function notifyStaffOfDeposit(input: {
  clientId: string;
  depositId: string;
  ref: string;
  currency: string;
  amount: number;
  method: string;
  title: string;
  kind: string;
}) {
  const { owner, recipients } = await staffRecipients(input.clientId);
  const link = `${appOrigin()}/admin/finance?deposit=${encodeURIComponent(input.ref)}`;
  const body = `${owner.name} · ${input.ref} · ${input.currency} ${input.amount} · ${input.method}`;
  for (const recipient of recipients) {
    await notifyUser({
      userId: recipient.userId,
      kind: input.kind,
      title: input.title,
      body,
      href: `/admin/finance?deposit=${encodeURIComponent(input.ref)}`,
      depositId: input.depositId,
    });
    if (recipient.email) {
      await sendDepositEmail({
        to: recipient.email,
        subject: `${input.title}: ${input.ref}`,
        html: depositRequestEmailHtml({
          clientName: owner.name,
          ref: input.ref,
          currency: input.currency,
          amount: input.amount,
          method: input.method,
          link,
        }),
      }).catch((error) => console.error("[tradexa] deposit staff mail failed", error));
    }
  }
}

async function notifyClient(input: {
  clientId: string;
  depositId: string;
  title: string;
  body: string;
  kind: string;
  emailHtml: string;
  subject: string;
}) {
  const owner = await clientOwnership(input.clientId);
  await notifyUser({
    userId: owner.user_id,
    kind: input.kind,
    title: input.title,
    body: input.body,
    href: `/dashboard/deposit?ref=${encodeURIComponent(input.depositId)}`,
    depositId: input.depositId,
  });
  if (owner.email) {
    await sendDepositEmail({
      to: owner.email,
      subject: input.subject,
      html: input.emailHtml,
    }).catch((error) => console.error("[tradexa] deposit client mail failed", error));
  }
}

export async function createClientDeposit(input: {
  clientId: string;
  currency: string;
  amount: number;
  paymentMethodId: string;
  autoMt5Id?: string | null;
  wallet?: string | null;
}) {
  assertDepositWallet(input.wallet);
  const gate = await loadClientGate(input.clientId);
  assertFinancialAction("deposit", gate.verification, gate.account);
  await ensureFinance(input.clientId);
  const wallet = await listWallet(input.clientId);
  const currency = assertAllowedRealCurrency(input.currency, wallet.localCurrency);
  if (currency === "DEMO") throw new Error("Demo cannot be funded from a deposit.");
  assertDepositWallet(currency);
  const methods = await listPaymentMethods(false);
  const method = methods.find((row) => row.id === input.paymentMethodId);
  if (!method) throw new Error("Choose a payment method.");
  if (input.autoMt5Id) {
    const { getMt5Adapter } = await import("@/lib/mt5-adapter");
    const { assertDepositAutoTransferTarget } = await import("@/lib/demo-isolation");
    const account = await getMt5Adapter().getAccount(input.autoMt5Id);
    assertDepositAutoTransferTarget(account, input.clientId);
  }

  const payment = await resolveClientPaymentDetails(input.clientId, currency, method.id);
  const now = nowDate();
  const window = planDepositWindow({ hasPaymentDetails: Boolean(payment), now });
  const sql = await getSql();
  const id = crypto.randomUUID();
  const ref = makeLedgerRef();
  await sql.query(
    `
    insert into deposit_requests (
      id, ref, client_id, currency, amount, status, auto_mt5_id,
      payment_method_id, payment_method_name, payment_label, payment_details,
      payment_window_started_at, expires_at
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
    `,
    [
      id,
      ref,
      input.clientId,
      currency,
      input.amount,
      window.status,
      input.autoMt5Id ?? null,
      method.id,
      method.name,
      payment?.label ?? null,
      payment?.details ?? null,
      window.paymentWindowStartedAt?.toISOString() ?? null,
      window.expiresAt?.toISOString() ?? null,
    ],
  );

  await notifyStaffOfDeposit({
    clientId: input.clientId,
    depositId: id,
    ref,
    currency,
    amount: input.amount,
    method: method.name,
    title: window.status === "awaiting_payment_details" ? "Deposit awaiting payment details" : "New deposit request",
    kind: "deposit_created",
  });

  const row = await loadDeposit(id);
  return toView(row!, now);
}

export async function listClientDeposits(clientId: string) {
  await expireDueDeposits(clientId);
  const sql = await getSql();
  const now = nowDate();
  const rows = await sql<DepositRow>`
    select d.*, c.name as client_name
    from deposit_requests d
    join clients c on c.id = d.client_id
    where d.client_id = ${clientId}
    order by d.created_at desc
    limit 40
  `;
  return rows.map((row) => toView(row, now));
}

export async function getClientDeposit(clientId: string, depositId: string) {
  await expireDueDeposits(clientId);
  const row = await loadDeposit(depositId);
  if (!row || row.client_id !== clientId) throw new Error("Unknown deposit request.");
  return toView(row, nowDate());
}

export async function attachDepositReceipt(clientId: string, depositId: string, fileName: string, fileData: string) {
  if (fileData.length > 1_800_000) throw new Error("Receipt file is too large.");
  const lower = fileName.toLowerCase();
  const looksPdf = lower.endsWith(".pdf") || fileData.startsWith("data:application/pdf");
  const looksImage = /\.(png|jpe?g|gif|webp)$/i.test(lower) || fileData.startsWith("data:image/");
  if (!looksPdf && !looksImage) throw new Error("Upload an image or PDF receipt.");
  await expireDueDeposits(clientId);
  const row = await loadDeposit(depositId);
  if (!row || row.client_id !== clientId) throw new Error("Unknown deposit request.");
  const now = nowDate();
  assertReceiptUploadAllowed({ status: row.status, expiresAt: row.expires_at, now });
  const sql = await getSql();
  const updated = await sql.query<{ id: string }>(
    `
    update deposit_requests
    set proof_name = $3, proof_data = $4, receipt_uploaded_at = $5::timestamptz, status = 'receipt_uploaded'
    where id = $1 and client_id = $2 and status in ('awaiting_payment', 'pending')
      and (expires_at is null or expires_at > $5::timestamptz)
    returning id
    `,
    [depositId, clientId, fileName.slice(0, 120), fileData, now.toISOString()],
  );
  if (!updated[0]) throw new Error("That deposit request is not open.");
  await notifyStaffOfDeposit({
    clientId,
    depositId,
    ref: row.ref,
    currency: row.currency,
    amount: num(row.amount),
    method: row.payment_method_name ?? "Payment",
    title: "Deposit receipt uploaded",
    kind: "deposit_receipt",
  });
  return getClientDeposit(clientId, depositId);
}

export async function attachDepositPaymentDetails(
  actor: Viewer,
  input: { depositId: string; label: string; details: string; saveForClient?: boolean },
) {
  const row = await loadDeposit(input.depositId);
  if (!row) throw new Error("Unknown deposit request.");
  await assertStaffScope(actor, row.client_id);
  await expireDueDeposits(row.client_id);
  const fresh = await loadDeposit(row.id);
  if (!fresh) throw new Error("Unknown deposit request.");
  if (normalizeDepositStatus(fresh.status) !== "awaiting_payment_details") {
    throw new Error("That request is not awaiting payment details.");
  }
  const label = input.label.trim();
  const details = input.details.trim();
  if (label.length < 2 || details.length < 4) throw new Error("Enter the payment account label and details.");
  const now = nowDate();
  const window = startWindowOnDetailsAttached(now);
  const sql = await getSql();
  const updated = await sql.query<{ id: string }>(
    `
    update deposit_requests
    set payment_label = $2,
        payment_details = $3,
        status = 'awaiting_payment',
        payment_window_started_at = $4::timestamptz,
        expires_at = $5::timestamptz
    where id = $1 and status = 'awaiting_payment_details'
    returning id
    `,
    [fresh.id, label, details, window.paymentWindowStartedAt.toISOString(), window.expiresAt.toISOString()],
  );
  if (!updated[0]) throw new Error("That request is not awaiting payment details.");
  if (input.saveForClient !== false) {
    await saveClientPaymentDetails(actor, {
      clientId: fresh.client_id,
      currency: fresh.currency,
      methodId: fresh.payment_method_id,
      label,
      details,
    });
  }
  const link = `${appOrigin()}/dashboard/deposit?ref=${encodeURIComponent(fresh.ref)}`;
  await notifyClient({
    clientId: fresh.client_id,
    depositId: fresh.id,
    kind: "deposit_details",
    title: "Payment details are ready",
    body: `Payment details for deposit ${fresh.ref} are available. Complete payment within 2 hours.`,
    subject: `Payment details for deposit ${fresh.ref}`,
    emailHtml: `<p>Payment details for your deposit request ${fresh.ref} are now available.</p><p>Complete payment within 2 hours and upload the receipt.</p><p><a href="${link}">Open the deposit request</a></p>`,
  });
  const next = await loadDeposit(fresh.id);
  return toView(next!, now);
}

async function alreadyCredited(ref: string) {
  const sql = await getSql();
  const key = `deposit-credit-${ref}`;
  const rows = await sql<{ ref: string }>`
    select ref from ledger_entries where idempotency_key = ${key} or ref = ${ref}
  `;
  return Boolean(rows[0]);
}

export async function confirmClientDeposit(input: {
  depositRef: string;
  amount: number;
  actor: Viewer;
  note?: string | null;
  eventId?: string | null;
  requireReceipt?: boolean;
}) {
  const sql = await getSql();
  if (input.eventId) {
    const seen = await sql<{ id: string }>`select id from payment_webhook_events where event_id = ${input.eventId}`;
    if (seen[0]) return { ok: true, duplicate: true };
  }
  await expireDueDeposits();
  const deposit = await loadDeposit(input.depositRef);
  if (!deposit) throw new Error("Unknown deposit reference.");
  await assertStaffScope(input.actor, deposit.client_id);
  if (Math.abs(num(deposit.amount) - input.amount) > 0.009) {
    throw new Error("Confirmed amount does not match the deposit request.");
  }

  const credited = await alreadyCredited(deposit.ref);
  const plan = creditDepositOnce({ status: deposit.status, alreadyCredited: credited });
  if (plan.duplicate) {
    if (normalizeDepositStatus(deposit.status) !== "confirmed") {
      await sql.query(
        `update deposit_requests set status = 'confirmed', decided_by = $2, decided_at = now(), decision_note = $3 where id = $1`,
        [deposit.id, input.actor.userId, input.note ?? null],
      );
    }
    return { ok: true, duplicate: true };
  }
  if (input.requireReceipt !== false) assertStaffConfirmAllowed(deposit.status);

  const key = `deposit-credit-${deposit.ref}`;
  const claimed = await sql.query<{ id: string }>(
    `
    insert into transfer_intents (id, idempotency_key, client_id, kind, status, payload)
    values ($1,$2,$3,'deposit_credit','pending',$4)
    on conflict (idempotency_key) do nothing
    returning id
    `,
    [crypto.randomUUID(), key, deposit.client_id, JSON.stringify({ ref: deposit.ref })],
  );
  if (!claimed[0] && (await alreadyCredited(deposit.ref))) {
    return { ok: true, duplicate: true };
  }

  const updated = await sql.query<{ id: string }>(
    `
    update deposit_requests
    set status = 'confirmed', decided_by = $2, decided_at = now(), decision_note = $3
    where id = $1 and status in ('receipt_uploaded', 'awaiting_payment', 'pending')
    returning id
    `,
    [deposit.id, input.actor.userId, input.note ?? null],
  );
  if (!updated[0] && normalizeDepositStatus((await loadDeposit(deposit.id))?.status ?? "") !== "confirmed") {
    throw new Error("That deposit is not pending.");
  }

  if (!(await alreadyCredited(deposit.ref))) {
    await writeLedger({
      clientId: deposit.client_id,
      category: "Deposit",
      currency: deposit.currency,
      amount: num(deposit.amount),
      actorId: input.actor.userId,
      actorName: input.actor.name,
      note: input.note ?? `Deposit ${deposit.ref}`,
      ref: deposit.ref,
      idempotencyKey: key,
    });
    await creditAvailable(deposit.client_id, deposit.currency, num(deposit.amount));
  }
  await sql.query(
    `update transfer_intents set status = 'completed', result = $2 where idempotency_key = $1`,
    [key, JSON.stringify({ ok: true })],
  );
  if (input.eventId) {
    await sql.query(
      `insert into payment_webhook_events (id, event_id, deposit_ref, amount) values ($1,$2,$3,$4)`,
      [crypto.randomUUID(), input.eventId, deposit.ref, input.amount],
    );
  }
  if (deposit.auto_mt5_id) {
    const { getMt5Adapter } = await import("@/lib/mt5-adapter");
    const { assertDepositAutoTransferTarget } = await import("@/lib/demo-isolation");
    const { transferWalletToMt5 } = await import("@/lib/finance.server");
    const autoAccount = await getMt5Adapter().getAccount(deposit.auto_mt5_id);
    assertDepositAutoTransferTarget(autoAccount, deposit.client_id);
    await transferWalletToMt5({
      clientId: deposit.client_id,
      accountId: deposit.auto_mt5_id,
      currency: deposit.currency,
      amount: num(deposit.amount),
      idempotencyKey: `auto-${deposit.ref}`,
    });
  }
  const link = `${appOrigin()}/dashboard/deposit?ref=${encodeURIComponent(deposit.ref)}`;
  await notifyClient({
    clientId: deposit.client_id,
    depositId: deposit.id,
    kind: "deposit_confirmed",
    title: "Deposit confirmed",
    body: `Deposit ${deposit.ref} was confirmed and credited to your Real wallet.`,
    subject: `Deposit ${deposit.ref} confirmed`,
    emailHtml: `<p>Your deposit ${deposit.ref} was confirmed.</p><p>${deposit.currency} ${num(deposit.amount)} was credited to your Real wallet.</p><p><a href="${link}">View the request</a></p>`,
  });
  return { ok: true, duplicate: false };
}

export async function rejectClientDeposit(depositRef: string, actor: Viewer, note: string) {
  const reason = note.trim();
  if (reason.length < 2) throw new Error("Add a rejection reason.");
  await expireDueDeposits();
  const deposit = await loadDeposit(depositRef);
  if (!deposit) throw new Error("Unknown deposit reference.");
  await assertStaffScope(actor, deposit.client_id);
  if (!isOpenDepositStatus(deposit.status)) throw new Error("That deposit is not pending.");
  const sql = await getSql();
  await sql.query(
    `update deposit_requests set status = 'rejected', decided_by = $2, decided_at = now(), decision_note = $3 where id = $1`,
    [deposit.id, actor.userId, reason],
  );
  const link = `${appOrigin()}/dashboard/deposit?ref=${encodeURIComponent(deposit.ref)}`;
  await notifyClient({
    clientId: deposit.client_id,
    depositId: deposit.id,
    kind: "deposit_rejected",
    title: "Deposit rejected",
    body: `Deposit ${deposit.ref} was rejected: ${reason}`,
    subject: `Deposit ${deposit.ref} rejected`,
    emailHtml: `<p>Your deposit ${deposit.ref} was rejected.</p><p>Reason: ${reason}</p><p><a href="${link}">View the request</a></p>`,
  });
  return { ok: true };
}

export async function listStaffDeposits(viewer: Viewer) {
  if (viewer.role !== "admin" && viewer.role !== "technician") throw new Error("Staff only.");
  await expireDueDeposits();
  const sql = await getSql();
  const now = nowDate();
  const rows =
    viewer.role === "technician"
      ? await sql<DepositRow>`
          select d.*, c.name as client_name
          from deposit_requests d
          join clients c on c.id = d.client_id
          order by d.created_at desc
          limit 80
        `
      : await sql.query<DepositRow>(
          `
          select d.*, c.name as client_name
          from deposit_requests d
          join clients c on c.id = d.client_id
          left join referrer_codes rc on rc.id = c.referrer_code_id
          where c.referred_by = $1 or rc.admin_user_id = $1
          order by d.created_at desc
          limit 80
          `,
          [viewer.userId],
        );
  return rows.map((row) => toView(row, now));
}

export async function listNotifications(userId: string) {
  const sql = await getSql();
  const rows = await sql<{
    id: string;
    kind: string;
    title: string;
    body: string;
    href: string | null;
    deposit_id: string | null;
    read_at: Date | string | null;
    created_at: Date | string;
  }>`
    select id, kind, title, body, href, deposit_id, read_at, created_at
    from app_notifications
    where recipient_user_id = ${userId}
    order by created_at desc
    limit 40
  `;
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    href: row.href,
    depositId: row.deposit_id,
    readAt: stamp(row.read_at),
    createdAt: stamp(row.created_at) ?? "",
  }));
}

export async function unreadNotificationCount(userId: string) {
  const sql = await getSql();
  const rows = await sql<{ n: number | string }>`
    select count(*) as n from app_notifications
    where recipient_user_id = ${userId} and read_at is null
  `;
  return num(rows[0]?.n);
}

export async function markNotificationsRead(userId: string, ids?: string[]) {
  const sql = await getSql();
  if (ids?.length) {
    for (const id of ids) {
      await sql.query(
        `update app_notifications set read_at = now() where recipient_user_id = $1 and id = $2 and read_at is null`,
        [userId, id],
      );
    }
  } else {
    await sql.query(
      `update app_notifications set read_at = now() where recipient_user_id = $1 and read_at is null`,
      [userId],
    );
  }
  return { ok: true };
}

export async function depositHomeForClient(clientId: string) {
  await ensureFinance(clientId);
  const wallet = await listWallet(clientId);
  return {
    currencies: wallet.balances.map((row) => row.currency).filter((code) => code !== "DEMO"),
    methods: await listPaymentMethods(false),
    deposits: await listClientDeposits(clientId),
    serverNow: nowDate().toISOString(),
  };
}

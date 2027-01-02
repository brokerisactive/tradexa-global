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
  assertDepositCanBeConfirmed,
  assertStaffConfirmAllowed,
  creditDepositOnce,
  assertCanDeletePaymentDetails,
  assertCanSavePaymentDetails,
  depositStatusLabel,
  exactCurrencyPaymentDetails,
  formatClientPaymentDetails,
  hourUnit,
  isOpenDepositStatus,
  normalizeDepositStatus,
  normalizeVisibleHours,
  paymentDetailsAvailableMessage,
  paymentDetailsLabel,
  paymentDetailsSetterLabel,
  paymentDetailsUpdatedMessage,
  planDepositWindow,
  redactDepositPaymentForViewer,
  shouldExpireDeposit,
  staffCanAccessClient,
  staffCanConfirmDeposit,
  staffCanSeeDepositInQueue,
  staffCanSeeDepositNotification,
  staffCanSeeDepositReceipt,
  staffShouldReceiveDepositNotice,
  staffVisiblePaymentRecord,
  startWindowOnDetailsAttached,
  visibleHoursOrDefault,
  depositReceiptPath,
  DEPOSIT_CREATE_IDEMPOTENCY_WINDOW_MS,
  isDuplicateDepositCandidate,
  canUploadOrReplaceDepositReceipt,
  clientCanOpenDepositDetails,
  clientDepositDetailsPath,
  clientOwnsDeposit,
} from "@/lib/deposit-flow";
import {
  appOrigin,
  clientDepositConfirmedEmailHtml,
  clientDepositCreatedEmailHtml,
  clientDepositReceiptEmailHtml,
  clientDepositRejectedEmailHtml,
  depositRequestEmailHtml,
  sendDepositEmail,
} from "@/lib/deposit-mail.server";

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
  paymentWindowHours: number | null;
  paymentWindowStartedAt: string | null;
  expiresAt: string | null;
  receiptUploadedAt: string | null;
  proofName: string | null;
  proofUrl: string | null;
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
  payment_window_hours: number | string | null;
  payment_details_set_by_role: string | null;
  payment_details_set_by_user_id: string | null;
  payment_details_set_by_name: string | null;
  payment_window_started_at: Date | string | null;
  expires_at: Date | string | null;
  receipt_uploaded_at: Date | string | null;
  proof_name: string | null;
  proof_data: string | null;
  decision_note: string | null;
  created_at: Date | string;
  auto_mt5_id?: string | null;
  idempotency_key?: string | null;
};

function isUniqueViolation(error: unknown) {
  const code = typeof error === "object" && error && "code" in error ? String((error as { code?: unknown }).code ?? "") : "";
  const message = error instanceof Error ? error.message : String(error ?? "");
  return code === "23505" || /duplicate key|unique constraint/i.test(message);
}

function normalizeIdempotencyKey(value: string | null | undefined) {
  const key = String(value ?? "").trim().slice(0, 80);
  return key || null;
}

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

function toView(row: DepositRow, serverNow: Date, viewerRole?: string): DepositView {
  const status = shouldExpireDeposit({
    status: row.status,
    expiresAt: row.expires_at,
    now: serverNow,
  })
    ? "expired"
    : normalizeDepositStatus(row.status);
  const payment = redactDepositPaymentForViewer({
    viewerRole,
    setByRole: row.payment_details_set_by_role,
    paymentLabel: row.payment_label,
    paymentDetails: row.payment_details,
    paymentWindowHours: row.payment_window_hours == null ? null : num(row.payment_window_hours),
  });
  const receiptVisible =
    !viewerRole || staffCanSeeDepositReceipt(viewerRole, row.payment_details_set_by_role);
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
    paymentLabel: payment.paymentLabel,
    paymentDetails: payment.paymentDetails,
    paymentWindowHours: payment.paymentWindowHours,
    paymentWindowStartedAt: stamp(row.payment_window_started_at),
    expiresAt: stamp(row.expires_at),
    receiptUploadedAt: receiptVisible ? stamp(row.receipt_uploaded_at) : null,
    proofName: receiptVisible ? row.proof_name : null,
    proofUrl: receiptVisible && row.proof_data ? depositReceiptPath(row.id) : null,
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

type ClientPaymentRow = {
  id: string;
  currency: string;
  method_id: string | null;
  label: string;
  details: string;
  bank_name: string | null;
  account_name: string | null;
  account_number: string | null;
  sort_code: string | null;
  iban: string | null;
  swift: string | null;
  instructions: string | null;
  visible_hours: number | string | null;
  set_by_role: string | null;
  set_by_user_id: string | null;
  set_by_name?: string | null;
};

export type ClientPaymentDetailsView = {
  id: string;
  currency: string;
  methodId: string | null;
  methodName: string | null;
  bankName: string;
  accountName: string;
  accountNumber: string;
  sortCode: string;
  iban: string;
  swift: string;
  instructions: string;
  label: string;
  details: string;
  visibleHours: number | null;
  setByRole: string | null;
  setByName: string | null;
  setterLabel: string;
  canEdit: boolean;
};

function mapPaymentRow(
  row: ClientPaymentRow,
  methodName: string | null = null,
  viewerRole?: string,
): ClientPaymentDetailsView {
  const fields = {
    bankName: row.bank_name,
    accountName: row.account_name,
    accountNumber: row.account_number,
    sortCode: row.sort_code,
    iban: row.iban,
    swift: row.swift,
    instructions: row.instructions,
    methodName,
    label: row.label,
    details: row.details,
  };
  return {
    id: row.id,
    currency: row.currency,
    methodId: row.method_id,
    methodName,
    bankName: row.bank_name ?? "",
    accountName: row.account_name ?? "",
    accountNumber: row.account_number ?? "",
    sortCode: row.sort_code ?? "",
    iban: row.iban ?? "",
    swift: row.swift ?? "",
    instructions: row.instructions ?? "",
    label: paymentDetailsLabel(fields, row.currency),
    details: formatClientPaymentDetails(fields) || row.details,
    visibleHours: visibleHoursOrDefault(row.visible_hours),
    setByRole: row.set_by_role,
    setByName: row.set_by_name ?? null,
    setterLabel: paymentDetailsSetterLabel(row.set_by_role, row.set_by_name),
    canEdit: viewerRole === "technician" || (viewerRole === "admin" && row.set_by_role !== "technician"),
  };
}

async function clientPaymentRows(clientId: string) {
  const sql = await getSql();
  return sql<ClientPaymentRow>`
    select d.id, d.currency, d.method_id, d.label, d.details, d.bank_name, d.account_name, d.account_number,
           d.sort_code, d.iban, d.swift, d.instructions, d.visible_hours, d.set_by_role, d.set_by_user_id,
           s.name as set_by_name
    from client_payment_details d
    left join staff s on s.user_id = d.set_by_user_id
    where d.client_id = ${clientId}
    order by d.currency
  `;
}

async function methodNameFor(methodId: string | null) {
  if (!methodId) return null;
  const methods = await listPaymentMethods(true);
  return methods.find((row) => row.id === methodId)?.name ?? null;
}

export async function resolveClientPaymentDetails(clientId: string, currency: string, _methodId?: string) {
  const rows = (await clientPaymentRows(clientId)).map((row) => ({
    ...row,
    methodId: row.method_id,
  }));
  const matched = exactCurrencyPaymentDetails(rows, currency);
  if (!matched) return null;
  const view = mapPaymentRow(matched, await methodNameFor(matched.method_id));
  if (!view.details.trim()) return null;
  return {
    label: view.label,
    details: view.details,
    currency: currency.toUpperCase(),
    visibleHours: view.visibleHours ?? 2,
    setByRole: view.setByRole,
    setByUserId: matched.set_by_user_id,
    setByName: view.setByName,
  };
}

export async function clientCurrencyPaymentDetails(clientId: string, currency: string) {
  return resolveClientPaymentDetails(clientId, currency);
}

async function clientWalletCurrencies(clientId: string) {
  await ensureFinance(clientId);
  const wallet = await listWallet(clientId);
  return wallet.balances.map((row) => row.currency);
}

export async function saveClientPaymentDetails(
  actor: Viewer,
  input: {
    clientId: string;
    currency?: string | null;
    methodId?: string | null;
    label?: string | null;
    details?: string | null;
    bankName?: string | null;
    accountName?: string | null;
    accountNumber?: string | null;
    sortCode?: string | null;
    iban?: string | null;
    swift?: string | null;
    instructions?: string | null;
    visibleHours?: number | null;
  },
) {
  await assertStaffScope(actor, input.clientId);
  assertCanSavePaymentDetails(actor.role);
  const currencies = await clientWalletCurrencies(input.clientId);
  const local = (await listWallet(input.clientId)).localCurrency;
  const currency = assertAllowedRealCurrency(String(input.currency ?? ""), local);
  if (!currencies.includes(currency)) {
    throw new Error(`Choose one of this Client's wallet currencies: ${currencies.join(", ")}.`);
  }
  const legacyDetails = String(input.details ?? "").trim();
  const bankName = String(input.bankName ?? input.label ?? "").trim();
  const accountName = String(input.accountName ?? input.label ?? "").trim();
  const accountNumber = String(input.accountNumber ?? (legacyDetails ? "See instructions" : "")).trim();
  const sortCode = String(input.sortCode ?? "").trim();
  const iban = String(input.iban ?? "").trim();
  const swift = String(input.swift ?? "").trim();
  const instructions = String(input.instructions ?? input.details ?? "").trim();
  if (bankName.length < 2) throw new Error("Enter the bank name.");
  if (accountName.length < 2) throw new Error("Enter the account name.");
  if (accountNumber.length < 2) throw new Error("Enter the account number.");
  const methodId = input.methodId || null;
  if (methodId) {
    const methods = await listPaymentMethods(true);
    if (!methods.some((row) => row.id === methodId)) throw new Error("Choose a payment method.");
  }
  const methodName = await methodNameFor(methodId);
  const fields = { bankName, accountName, accountNumber, sortCode, iban, swift, instructions, methodName };
  const label = paymentDetailsLabel(fields, currency);
  const details = formatClientPaymentDetails(fields);
  const visibleHours = normalizeVisibleHours(input.visibleHours ?? 2);
  const setByRole = actor.role === "technician" ? "technician" : "admin";
  const sql = await getSql();
  const existing = await sql<{ id: string; set_by_role: string | null }>`
    select id, set_by_role from client_payment_details
    where client_id = ${input.clientId} and currency = ${currency}
    limit 1
  `;
  if (existing[0]) {
    await sql.query(
      `
      update client_payment_details
      set method_id = $2, label = $3, details = $4, bank_name = $5, account_name = $6, account_number = $7,
          sort_code = $8, iban = $9, swift = $10, instructions = $11, set_by_user_id = $12, updated_at = now(),
          visible_hours = $13, set_by_role = $14
      where id = $1
      `,
      [
        existing[0].id,
        methodId,
        label,
        details,
        bankName,
        accountName,
        accountNumber,
        sortCode,
        iban,
        swift,
        instructions,
        actor.userId,
        visibleHours,
        setByRole,
      ],
    );
  } else {
    await sql.query(
      `
      insert into client_payment_details (
        id, client_id, currency, method_id, label, details, bank_name, account_name, account_number,
        sort_code, iban, swift, instructions, set_by_user_id, visible_hours, set_by_role
      ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
      `,
      [
        crypto.randomUUID(),
        input.clientId,
        currency,
        methodId,
        label,
        details,
        bankName,
        accountName,
        accountNumber,
        sortCode,
        iban,
        swift,
        instructions,
        actor.userId,
        visibleHours,
        setByRole,
      ],
    );
  }
  await attachSavedDetailsToPendingDeposits(input.clientId, currency, {
    label,
    details,
    hours: visibleHours,
    setByRole,
    setByUserId: actor.userId,
    setByName: actor.name,
  });
  if (setByRole === "technician") {
    await notifyTechniciansOfPaymentDetails({
      clientId: input.clientId,
      currency,
    });
  }
  return listManagedClientPaymentDetails(actor, input.clientId);
}

export async function deleteClientPaymentDetails(actor: Viewer, clientId: string, currency: string) {
  await assertStaffScope(actor, clientId);
  const code = currency.toUpperCase();
  const sql = await getSql();
  const existing = await sql<{ set_by_role: string | null }>`
    select set_by_role from client_payment_details where client_id = ${clientId} and currency = ${code} limit 1
  `;
  if (existing[0]) assertCanDeletePaymentDetails(actor.role, existing[0].set_by_role);
  else if (actor.role !== "admin" && actor.role !== "technician") {
    throw new Error("Admin or TwinkleTechnician only.");
  }
  await sql.query(`delete from client_payment_details where client_id = $1 and currency = $2`, [clientId, code]);
  return listManagedClientPaymentDetails(actor, clientId);
}

export async function listClientPaymentDetails(actor: Viewer, clientId: string) {
  await assertStaffScope(actor, clientId);
  const rows = await clientPaymentRows(clientId);
  const methods = await listPaymentMethods(true);
  return rows
    .filter((row) => staffVisiblePaymentRecord(actor.role, row))
    .map((row) => mapPaymentRow(row, methods.find((method) => method.id === row.method_id)?.name ?? null, actor.role));
}

export async function listManagedClientPaymentDetails(actor: Viewer, clientId: string) {
  await assertStaffScope(actor, clientId);
  const currencies = await clientWalletCurrencies(clientId);
  const details = await listClientPaymentDetails(actor, clientId);
  return {
    currencies: currencies.map((currency) => ({
      currency,
      details: details.find((row) => row.currency === currency) ?? null,
    })),
    methods: await listPaymentMethods(false),
    viewerRole: actor.role,
  };
}

async function attachSavedDetailsToPendingDeposits(
  clientId: string,
  currency: string,
  payment: {
    label: string;
    details: string;
    hours: number;
    setByRole: string;
    setByUserId: string;
    setByName: string;
  },
) {
  await expireDueDeposits(clientId);
  const sql = await getSql();
  const pending = await sql<{ id: string; ref: string; currency: string; status: string; payment_details: string | null }>`
    select id, ref, currency, status, payment_details
    from deposit_requests
    where client_id = ${clientId}
      and currency = ${currency}
      and status in ('awaiting_payment_details', 'awaiting_payment', 'pending')
      and proof_data is null
  `;
  if (pending.length === 0) return;
  const now = nowDate();
  const window = startWindowOnDetailsAttached(now, payment.hours);
  for (const row of pending) {
    const alreadyAttached = normalizeDepositStatus(row.status) === "awaiting_payment";
    const updated = await sql.query<{ id: string }>(
      `
      update deposit_requests
      set payment_label = $2,
          payment_details = $3,
          status = 'awaiting_payment',
          payment_window_started_at = $4::timestamptz,
          expires_at = $5::timestamptz,
          payment_window_hours = $6,
          payment_details_set_by_role = $7,
          payment_details_set_by_user_id = $8,
          payment_details_set_by_name = $9
      where id = $1
        and status in ('awaiting_payment_details', 'awaiting_payment', 'pending')
        and proof_data is null
      returning id
      `,
      [
        row.id,
        payment.label,
        payment.details,
        window.paymentWindowStartedAt.toISOString(),
        window.expiresAt.toISOString(),
        window.hours,
        payment.setByRole,
        payment.setByUserId,
        payment.setByName,
      ],
    );
    if (!updated[0]) continue;
    const link = `${appOrigin()}${clientDepositDetailsPath(row.ref)}`;
    const hours = window.hours;
    const updatedNotice = alreadyAttached || Boolean(row.payment_details);
    const message = updatedNotice ? paymentDetailsUpdatedMessage(currency) : paymentDetailsAvailableMessage(currency);
    await notifyClient({
      clientId,
      depositId: row.id,
      kind: "deposit_details",
      title: updatedNotice ? "Payment details updated" : "Payment details available",
      body: `${message} Complete payment within ${hours} ${hourUnit(hours)}.`,
      subject: updatedNotice
        ? `Payment details updated for your ${currency} deposit`
        : `Payment details available for your ${currency} deposit`,
      emailHtml: `<p>${message}</p><p>Complete payment within ${hours} ${hourUnit(hours)} and upload the receipt.</p><p><a href="${link}">Open the deposit request</a></p>`,
    });
  }
}

async function notifyTechniciansOfPaymentDetails(input: { clientId: string; currency: string }) {
  const { owner, recipients } = await staffRecipients(input.clientId);
  for (const recipient of recipients) {
    if (!staffShouldReceiveDepositNotice(recipient.role, "technician", "payment_details_staff")) continue;
    await notifyUser({
      userId: recipient.userId,
      kind: "payment_details_staff",
      title: "Payment details saved",
      body: `${owner.name} · ${input.currency} payment details were saved.`,
      href: `/admin/clients/${encodeURIComponent(input.clientId)}`,
      depositId: input.clientId,
    });
    if (recipient.email) {
      await sendDepositEmail({
        to: recipient.email,
        subject: `Payment details saved for ${owner.name} (${input.currency})`,
        html: `<p>Payment details were saved for ${owner.name} (${input.currency}).</p>`,
      }).catch((error) => console.error("[tradexa] payment details staff mail failed", error));
    }
  }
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
  const technicians = await sql<{ user_id: string; email: string | null; role: string }>`
    select user_id, email, role from staff where role = 'technician'
  `;
  const adminId = owner.admin_user_id ?? owner.referred_by;
  const admin = adminId
    ? await sql<{ user_id: string; email: string | null; role: string }>`
        select user_id, email, role from staff where user_id = ${adminId} and role = 'admin'
      `
    : [];
  const seen = new Set<string>();
  const recipients: Array<{ userId: string; email: string | null; role: string }> = [];
  for (const row of [...admin, ...technicians]) {
    if (seen.has(row.user_id)) continue;
    seen.add(row.user_id);
    recipients.push({ userId: row.user_id, email: row.email, role: row.role });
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
  setByRole?: string | null;
}) {
  const { owner, recipients } = await staffRecipients(input.clientId);
  const link = `${appOrigin()}/admin/finance?deposit=${encodeURIComponent(input.ref)}`;
  const body = `${owner.name} · ${input.ref} · ${input.currency} ${input.amount} · ${input.method}`;
  for (const recipient of recipients) {
    if (!staffShouldReceiveDepositNotice(recipient.role, input.setByRole, input.kind)) continue;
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
    href: clientDepositDetailsPath(input.depositId),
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

async function findDepositByIdempotencyKey(clientId: string, key: string) {
  const sql = await getSql();
  const rows = await sql<DepositRow>`
    select d.*, c.name as client_name
    from deposit_requests d
    join clients c on c.id = d.client_id
    where d.client_id = ${clientId} and d.idempotency_key = ${key}
    limit 1
  `;
  return rows[0] ?? null;
}

async function findDuplicateClientDeposit(clientId: string, currency: string, amount: number, now: Date) {
  await expireDueDeposits(clientId);
  const sql = await getSql();
  const since = new Date(now.getTime() - DEPOSIT_CREATE_IDEMPOTENCY_WINDOW_MS).toISOString();
  const rows = await sql<DepositRow>`
    select d.*, c.name as client_name
    from deposit_requests d
    join clients c on c.id = d.client_id
    where d.client_id = ${clientId}
      and d.currency = ${currency}
      and d.amount = ${amount}
      and (
        d.created_at >= ${since}::timestamptz
        or d.status in ('awaiting_payment_details', 'awaiting_payment', 'pending')
      )
    order by d.created_at desc
    limit 5
  `;
  return (
    rows.find((row) =>
      isDuplicateDepositCandidate({
        currency: row.currency,
        amount: num(row.amount),
        status: row.status,
        createdAt: row.created_at,
        requestCurrency: currency,
        requestAmount: amount,
        now,
      }),
    ) ?? null
  );
}

async function notifyClientOfDepositCreated(view: DepositView) {
  const owner = await clientOwnership(view.clientId);
  if (!owner.email) return;
  const link = `${appOrigin()}${clientDepositDetailsPath(view.ref)}`;
  await sendDepositEmail({
    to: owner.email,
    subject: `Deposit request ${view.ref} created`,
    html: clientDepositCreatedEmailHtml({
      ref: view.ref,
      currency: view.currency,
      amount: view.amount,
      method: view.paymentMethodName ?? "Payment",
      status: view.statusLabel,
      link,
      paymentLabel: view.paymentLabel,
      paymentDetails: view.paymentDetails,
      paymentWindowHours: view.paymentWindowHours,
    }),
  }).catch((error) => console.error("[tradexa] deposit client created mail failed", error));
}

export async function createClientDeposit(input: {
  clientId: string;
  currency: string;
  amount: number;
  paymentMethodId: string;
  autoMt5Id?: string | null;
  wallet?: string | null;
  idempotencyKey?: string | null;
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

  const now = nowDate();
  const idempotencyKey = normalizeIdempotencyKey(input.idempotencyKey);
  if (idempotencyKey) {
    const existingKey = await findDepositByIdempotencyKey(input.clientId, idempotencyKey);
    if (existingKey) return toView(existingKey, now);
  }
  const duplicate = await findDuplicateClientDeposit(input.clientId, currency, input.amount, now);
  if (duplicate) return toView(duplicate, now);

  const payment = await resolveClientPaymentDetails(input.clientId, currency);
  const window = planDepositWindow({
    hasPaymentDetails: Boolean(payment),
    now,
    hours: payment?.visibleHours,
  });
  const sql = await getSql();
  const id = crypto.randomUUID();
  const ref = makeLedgerRef();
  try {
    await sql.query(
      `
      insert into deposit_requests (
        id, ref, client_id, currency, amount, status, auto_mt5_id,
        payment_method_id, payment_method_name, payment_label, payment_details,
        payment_window_started_at, expires_at, payment_window_hours,
        payment_details_set_by_role, payment_details_set_by_user_id, payment_details_set_by_name,
        idempotency_key
      ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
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
        window.hours,
        payment?.setByRole ?? null,
        payment?.setByUserId ?? null,
        payment?.setByName ?? null,
        idempotencyKey,
      ],
    );
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    if (idempotencyKey) {
      const existingKey = await findDepositByIdempotencyKey(input.clientId, idempotencyKey);
      if (existingKey) return toView(existingKey, nowDate());
    }
    const raced = await findDuplicateClientDeposit(input.clientId, currency, input.amount, nowDate());
    if (raced) return toView(raced, nowDate());
    throw error;
  }

  await notifyStaffOfDeposit({
    clientId: input.clientId,
    depositId: id,
    ref,
    currency,
    amount: input.amount,
    method: method.name,
    title: window.status === "awaiting_payment_details" ? "Deposit awaiting payment details" : "New deposit request",
    kind: "deposit_created",
    setByRole: payment?.setByRole ?? null,
  });

  const row = await loadDeposit(id);
  const view = toView(row!, now);
  await notifyClientOfDepositCreated(view);
  return view;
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

export async function listStaffClientDeposits(viewer: Viewer, clientId: string) {
  await assertStaffScope(viewer, clientId);
  const rows = await listClientDeposits(clientId);
  const sql = await getSql();
  const setters = await sql<{ id: string; payment_details_set_by_role: string | null; status: string }>`
    select id, payment_details_set_by_role, status from deposit_requests where client_id = ${clientId}
  `;
  const byId = new Map(setters.map((row) => [row.id, row]));
  return rows
    .filter((row) => {
      const source = byId.get(row.id);
      return staffCanSeeDepositInQueue(viewer.role, source?.payment_details_set_by_role, source?.status ?? row.status);
    })
    .map((row) => {
      const source = byId.get(row.id);
      if (staffCanSeeDepositReceipt(viewer.role, source?.payment_details_set_by_role)) return row;
      return { ...row, proofName: null, proofUrl: null, receiptUploadedAt: null, paymentLabel: null, paymentDetails: null, paymentWindowHours: null };
    });
}

function decodeReceiptDataUrl(dataUrl: string) {
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(dataUrl);
  if (!match) throw new Error("Receipt file is unavailable.");
  const mime = match[1] || "application/octet-stream";
  const payload = match[3] ?? "";
  const bytes = match[2] ? Buffer.from(payload, "base64") : Buffer.from(decodeURIComponent(payload), "utf8");
  return { mime, bytes };
}

export async function loadAuthorizedDepositReceipt(viewer: Viewer, depositId: string) {
  const row = await loadDeposit(depositId);
  if (!row?.proof_data) throw new Error("Unknown deposit receipt.");
  if (viewer.role === "client") {
    if (viewer.clientId !== row.client_id) throw new Error("Unknown deposit receipt.");
  } else {
    await assertStaffScope(viewer, row.client_id);
    if (!staffCanSeeDepositReceipt(viewer.role, row.payment_details_set_by_role)) {
      throw new Error("Unknown deposit receipt.");
    }
  }
  const decoded = decodeReceiptDataUrl(row.proof_data);
  return {
    fileName: row.proof_name ?? "receipt",
    mime: decoded.mime,
    bytes: decoded.bytes,
  };
}

export async function getClientDeposit(clientId: string, depositId: string) {
  await expireDueDeposits(clientId);
  const row = await loadDeposit(depositId);
  if (!row || !clientOwnsDeposit(clientId, row.client_id)) throw new Error("Unknown deposit request.");
  const view = toView(row, nowDate(), "client");
  if (!clientCanOpenDepositDetails(view.status)) throw new Error("Unknown deposit request.");
  return view;
}

export async function attachDepositReceipt(clientId: string, depositId: string, fileName: string, fileData: string) {
  if (fileData.length > 1_800_000) throw new Error("Receipt file is too large.");
  const lower = fileName.toLowerCase();
  const looksPdf = lower.endsWith(".pdf") || fileData.startsWith("data:application/pdf");
  const looksImage = /\.(png|jpe?g|gif|webp)$/i.test(lower) || fileData.startsWith("data:image/");
  if (!looksPdf && !looksImage) throw new Error("Upload an image or PDF receipt.");
  await expireDueDeposits(clientId);
  const row = await loadDeposit(depositId);
  if (!row || !clientOwnsDeposit(clientId, row.client_id)) throw new Error("Unknown deposit request.");
  const now = nowDate();
  const current = toView(row, now, "client");
  if (!clientCanOpenDepositDetails(current.status)) throw new Error("Unknown deposit request.");
  assertReceiptUploadAllowed({ status: row.status, expiresAt: row.expires_at, now });
  if (!canUploadOrReplaceDepositReceipt({ status: row.status, expiresAt: row.expires_at, now })) {
    throw new Error("That deposit request is not open for a receipt.");
  }
  const replacing = normalizeDepositStatus(row.status) === "receipt_uploaded";
  const sql = await getSql();
  const updated = await sql.query<{ id: string }>(
    `
    update deposit_requests
    set proof_name = $3, proof_data = $4, receipt_uploaded_at = $5::timestamptz, status = 'receipt_uploaded'
    where id = $1 and client_id = $2 and status in ('awaiting_payment', 'pending', 'receipt_uploaded')
      and (expires_at is null or expires_at > $5::timestamptz)
    returning id
    `,
    [depositId, clientId, fileName.slice(0, 120), fileData, now.toISOString()],
  );
  if (!updated[0]) throw new Error("That deposit request is not open.");
  if (!replacing) {
    await notifyStaffOfDeposit({
      clientId,
      depositId,
      ref: row.ref,
      currency: row.currency,
      amount: num(row.amount),
      method: row.payment_method_name ?? "Payment",
      title: "Deposit receipt uploaded",
      kind: "deposit_receipt",
      setByRole: row.payment_details_set_by_role,
    });
  }
  const uploaded = await getClientDeposit(clientId, depositId);
  const owner = await clientOwnership(clientId);
  if (owner.email) {
    const uploadedAt = uploaded.receiptUploadedAt ?? now.toISOString();
    await sendDepositEmail({
      to: owner.email,
      subject: "Payment receipt received – pending verification and confirmation",
      html: clientDepositReceiptEmailHtml({
        ref: uploaded.ref,
        currency: uploaded.currency,
        amount: uploaded.amount,
        uploadedAt,
        link: `${appOrigin()}${clientDepositDetailsPath(uploaded.ref)}`,
      }),
    }).catch((error) => console.error("[tradexa] deposit receipt client mail failed", error));
  }
  return uploaded;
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
  if (input.saveForClient !== false) {
    await saveClientPaymentDetails(actor, {
      clientId: fresh.client_id,
      currency: fresh.currency,
      methodId: fresh.payment_method_id,
      label,
      details,
    });
    const attached = await loadDeposit(fresh.id);
    return toView(attached!, nowDate(), actor.role);
  }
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
        expires_at = $5::timestamptz,
        payment_window_hours = $6,
        payment_details_set_by_role = $7,
        payment_details_set_by_user_id = $8,
        payment_details_set_by_name = $9
    where id = $1 and status = 'awaiting_payment_details'
    returning id
    `,
    [
      fresh.id,
      label,
      details,
      window.paymentWindowStartedAt.toISOString(),
      window.expiresAt.toISOString(),
      window.hours,
      actor.role === "technician" ? "technician" : "admin",
      actor.userId,
      actor.name,
    ],
  );
  if (!updated[0]) throw new Error("That request is not awaiting payment details.");
  const link = `${appOrigin()}${clientDepositDetailsPath(fresh.ref)}`;
  await notifyClient({
    clientId: fresh.client_id,
    depositId: fresh.id,
    kind: "deposit_details",
    title: "Payment details are ready",
    body: `Payment details for deposit ${fresh.ref} are available. Complete payment within ${window.hours} ${hourUnit(window.hours)}.`,
    subject: `Payment details for deposit ${fresh.ref}`,
    emailHtml: `<p>Payment details for your deposit request ${fresh.ref} are now available.</p><p>Complete payment within ${window.hours} ${hourUnit(window.hours)} and upload the receipt.</p><p><a href="${link}">Open the deposit request</a></p>`,
  });
  const next = await loadDeposit(fresh.id);
  return toView(next!, now, actor.role);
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
  if (!staffCanConfirmDeposit(input.actor.role, deposit.payment_details_set_by_role)) {
    throw new Error("Unknown deposit reference.");
  }
  if (Math.abs(num(deposit.amount) - input.amount) > 0.009) {
    throw new Error("Confirmed amount does not match the deposit request.");
  }

  assertDepositCanBeConfirmed(deposit.status);
  const credited = await alreadyCredited(deposit.ref);
  const plan = creditDepositOnce({ status: deposit.status, alreadyCredited: credited });
  if (!plan.credit) throw new Error("This deposit is already confirmed.");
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
  if (!claimed[0]) {
    throw new Error("This deposit is already confirmed.");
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
  if (!updated[0]) {
    throw new Error("That deposit cannot be confirmed.");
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
  const wallet = await listWallet(deposit.client_id);
  const availableBalance = wallet.balances.find((row) => row.currency === deposit.currency)?.available ?? 0;
  await notifyClient({
    clientId: deposit.client_id,
    depositId: deposit.id,
    kind: "deposit_confirmed",
    title: "Payment confirmed",
    body: `Deposit ${deposit.ref} was confirmed. ${deposit.currency} ${num(deposit.amount)} was credited to your Real wallet.`,
    subject: "Payment confirmed",
    emailHtml: clientDepositConfirmedEmailHtml({
      ref: deposit.ref,
      currency: deposit.currency,
      amount: num(deposit.amount),
      availableBalance,
      walletLink: `${appOrigin()}/dashboard/wallet`,
    }),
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
  if (!staffCanConfirmDeposit(actor.role, deposit.payment_details_set_by_role)) {
    throw new Error("Unknown deposit reference.");
  }
  if (!isOpenDepositStatus(deposit.status)) throw new Error("That deposit is not pending.");
  const sql = await getSql();
  const rejected = await sql.query<{ id: string }>(
    `
    update deposit_requests
    set status = 'rejected', decided_by = $2, decided_at = now(), decision_note = $3
    where id = $1 and status in ('awaiting_payment_details', 'awaiting_payment', 'receipt_uploaded', 'pending')
    returning id
    `,
    [deposit.id, actor.userId, reason],
  );
  if (!rejected[0]) throw new Error("That deposit is not pending.");
  const link = `${appOrigin()}${clientDepositDetailsPath(deposit.ref)}`;
  await notifyClient({
    clientId: deposit.client_id,
    depositId: deposit.id,
    kind: "deposit_rejected",
    title: "Deposit rejected",
    body: `Deposit ${deposit.ref} was rejected: ${reason}`,
    subject: `Deposit ${deposit.ref} rejected`,
    emailHtml: clientDepositRejectedEmailHtml({
      ref: deposit.ref,
      currency: deposit.currency,
      amount: num(deposit.amount),
      reason,
      link,
    }),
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
  return rows
    .filter((row) => staffCanSeeDepositInQueue(viewer.role, row.payment_details_set_by_role, row.status))
    .map((row) => toView(row, now, viewer.role));
}

async function staffRoleForUser(userId: string) {
  const sql = await getSql();
  const rows = await sql<{ role: string }>`select role from staff where user_id = ${userId} limit 1`;
  return rows[0]?.role ?? "client";
}

export async function listNotifications(userId: string) {
  const sql = await getSql();
  const role = await staffRoleForUser(userId);
  const rows = await sql<{
    id: string;
    kind: string;
    title: string;
    body: string;
    href: string | null;
    deposit_id: string | null;
    read_at: Date | string | null;
    created_at: Date | string;
    payment_details_set_by_role: string | null;
  }>`
    select n.id, n.kind, n.title, n.body, n.href, n.deposit_id, n.read_at, n.created_at,
           d.payment_details_set_by_role
    from app_notifications n
    left join deposit_requests d on d.id = n.deposit_id
    where n.recipient_user_id = ${userId}
    order by n.created_at desc
    limit 40
  `;
  return rows
    .filter((row) => staffCanSeeDepositNotification(role, row.kind, row.payment_details_set_by_role))
    .map((row) => ({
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
  const notices = await listNotifications(userId);
  return notices.filter((row) => !row.readAt).length;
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

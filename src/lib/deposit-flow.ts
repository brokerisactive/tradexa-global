/** Pure rules for the Client Real-wallet deposit request flow. */

export const DEFAULT_VISIBLE_HOURS = 2;
export const MIN_VISIBLE_HOURS = 1;
export const MAX_VISIBLE_HOURS = 72;
export const DEPOSIT_WINDOW_MS = DEFAULT_VISIBLE_HOURS * 60 * 60 * 1000;

export function normalizeVisibleHours(value: unknown) {
  const hours = typeof value === "number" ? value : Number(value ?? DEFAULT_VISIBLE_HOURS);
  if (!Number.isInteger(hours) || hours < MIN_VISIBLE_HOURS || hours > MAX_VISIBLE_HOURS) {
    throw new Error("Visible for must be a whole number of hours from 1 to 72.");
  }
  return hours;
}

export function visibleHoursOrDefault(value: unknown) {
  try {
    return normalizeVisibleHours(value ?? DEFAULT_VISIBLE_HOURS);
  } catch {
    return DEFAULT_VISIBLE_HOURS;
  }
}

export function hourUnit(hours: number, capitalized = false) {
  if (hours === 1) return capitalized ? "Hour" : "hour";
  return capitalized ? "Hours" : "hours";
}

export function depositReadyMessage(hours: number) {
  const n = visibleHoursOrDefault(hours);
  return `This Deposit request is available for only ${n} ${hourUnit(n)}, payment should be completed within ${n} ${hourUnit(n, true)} and upload the deposit receipt once payment is Completed.`;
}

export const DEPOSIT_READY_MESSAGE = depositReadyMessage(DEFAULT_VISIBLE_HOURS);

export const DEPOSIT_WAITING_MESSAGE =
  "System processing payment details. An Agent Account details will be available shortly, so you can make deposit. Once you get an agent account details ensure to make payment within the given period and upload payment receipt.";

export function paymentDetailsAvailableMessage(currency: string) {
  return `Payment details are now available for your ${currency.toUpperCase()} deposit.`;
}

export function paymentDetailsUpdatedMessage(currency: string) {
  return `Payment details were updated for your ${currency.toUpperCase()} deposit.`;
}

export function paymentWindowMs(hours: number) {
  return visibleHoursOrDefault(hours) * 60 * 60 * 1000;
}

export function staffCanSeePaymentDetails(viewerRole: string, setByRole: string | null | undefined) {
  if (viewerRole === "technician" || viewerRole === "client") return true;
  if (viewerRole !== "admin") return false;
  return setByRole !== "technician";
}

export function staffVisiblePaymentRecord<T extends { setByRole?: string | null; set_by_role?: string | null }>(
  viewerRole: string,
  row: T | null | undefined,
): T | null {
  if (!row) return null;
  const setByRole = row.setByRole ?? row.set_by_role;
  return staffCanSeePaymentDetails(viewerRole, setByRole) ? row : null;
}

export function redactDepositPaymentForViewer(input: {
  viewerRole?: string;
  setByRole: string | null | undefined;
  paymentLabel: string | null;
  paymentDetails: string | null;
  paymentWindowHours: number | null;
}) {
  const visible =
    !input.viewerRole || staffCanSeePaymentDetails(input.viewerRole, input.setByRole);
  if (visible) {
    return {
      paymentLabel: input.paymentLabel,
      paymentDetails: input.paymentDetails,
      paymentWindowHours: input.paymentWindowHours,
    };
  }
  return {
    paymentLabel: null,
    paymentDetails: null,
    paymentWindowHours: null,
  };
}

export function paymentDetailsSetterLabel(setByRole: string | null | undefined, setByName?: string | null) {
  if (setByRole === "technician") return "Set by TwinkleTechnician";
  if (setByRole === "admin") return `Set by Admin ${String(setByName ?? "").trim()}`.trim();
  return "";
}

export function assertCanSavePaymentDetails(viewerRole: string) {
  if (viewerRole === "technician" || viewerRole === "admin") return;
  throw new Error("Admin or TwinkleTechnician only.");
}

export function assertCanDeletePaymentDetails(viewerRole: string, existingSetByRole: string | null | undefined) {
  if (viewerRole === "technician") return;
  if (viewerRole !== "admin") throw new Error("Admin or TwinkleTechnician only.");
  if (existingSetByRole === "technician") {
    throw new Error("No payment details to remove for that currency.");
  }
}

export function shouldNotifyStaffOfPaymentDetails(setByRole: string, recipientRole: string) {
  return setByRole === "technician" && recipientRole === "technician";
}

export function staffCanSeePaymentDetailsNotification(viewerRole: string, kind: string) {
  if (kind !== "payment_details_staff") return true;
  return viewerRole === "technician";
}

export function staffCanSeeDepositReceipt(viewerRole: string, setByRole: string | null | undefined) {
  if (viewerRole === "technician" || viewerRole === "client") return true;
  if (viewerRole !== "admin") return false;
  return setByRole !== "technician";
}

export function staffCanConfirmDeposit(viewerRole: string, setByRole: string | null | undefined) {
  return staffCanSeeDepositReceipt(viewerRole, setByRole) && (viewerRole === "admin" || viewerRole === "technician");
}

export function staffCanSeeDepositInQueue(
  viewerRole: string,
  setByRole: string | null | undefined,
  status: string | null | undefined,
) {
  if (viewerRole === "technician") return true;
  if (viewerRole !== "admin") return false;
  if (setByRole !== "technician") return true;
  return normalizeDepositStatus(status) === "confirmed";
}

export function staffShouldReceiveDepositNotice(
  recipientRole: string,
  setByRole: string | null | undefined,
  kind: string,
) {
  if (kind === "payment_details_staff") return shouldNotifyStaffOfPaymentDetails(String(setByRole ?? ""), recipientRole);
  if ((kind === "deposit_receipt" || kind === "deposit_created") && setByRole === "technician") {
    return recipientRole === "technician";
  }
  return recipientRole === "admin" || recipientRole === "technician";
}

export function staffCanSeeDepositNotification(
  viewerRole: string,
  kind: string,
  setByRole: string | null | undefined,
) {
  if (!staffCanSeePaymentDetailsNotification(viewerRole, kind)) return false;
  if (viewerRole !== "admin") return true;
  if (setByRole !== "technician") return true;
  return kind !== "deposit_receipt" && kind !== "deposit_created" && kind !== "payment_details_staff";
}

export function depositReceiptPath(depositId: string) {
  return `/api/deposits/${encodeURIComponent(depositId)}/receipt`;
}

export const DEPOSIT_STATUSES = [
  "awaiting_payment_details",
  "awaiting_payment",
  "receipt_uploaded",
  "confirmed",
  "rejected",
  "expired",
] as const;

export type DepositStatus = (typeof DEPOSIT_STATUSES)[number];

export function normalizeDepositStatus(status: string | null | undefined): string {
  const value = String(status ?? "").trim();
  if (value === "pending") return "awaiting_payment";
  if (value === "approved") return "confirmed";
  return value;
}

export function depositStatusLabel(status: string | null | undefined): string {
  switch (normalizeDepositStatus(status)) {
    case "awaiting_payment_details":
      return "Awaiting payment details";
    case "awaiting_payment":
      return "Awaiting payment";
    case "receipt_uploaded":
      return "Receipt uploaded";
    case "confirmed":
      return "Confirmed";
    case "rejected":
      return "Rejected";
    case "expired":
      return "Expired";
    default:
      return String(status ?? "");
  }
}

export function planDepositWindow(input: { hasPaymentDetails: boolean; now: Date; hours?: number }) {
  if (input.hasPaymentDetails) {
    const hours = visibleHoursOrDefault(input.hours);
    return {
      status: "awaiting_payment" as const,
      paymentWindowStartedAt: input.now,
      expiresAt: new Date(input.now.getTime() + paymentWindowMs(hours)),
      hours,
    };
  }
  return {
    status: "awaiting_payment_details" as const,
    paymentWindowStartedAt: null,
    expiresAt: null,
    hours: null,
  };
}

export function startWindowOnDetailsAttached(now: Date, hours = DEFAULT_VISIBLE_HOURS) {
  const visibleHours = visibleHoursOrDefault(hours);
  return {
    status: "awaiting_payment" as const,
    paymentWindowStartedAt: now,
    expiresAt: new Date(now.getTime() + paymentWindowMs(visibleHours)),
    hours: visibleHours,
  };
}

export function remainingMs(expiresAt: Date | string | null | undefined, now: Date) {
  if (!expiresAt) return 0;
  const end = expiresAt instanceof Date ? expiresAt.getTime() : Date.parse(String(expiresAt));
  if (!Number.isFinite(end)) return 0;
  return Math.max(0, end - now.getTime());
}

export function formatCountdown(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function shouldExpireDeposit(input: {
  status: string;
  expiresAt: Date | string | null | undefined;
  now: Date;
}) {
  if (normalizeDepositStatus(input.status) !== "awaiting_payment") return false;
  if (!input.expiresAt) return false;
  return remainingMs(input.expiresAt, input.now) <= 0;
}

export function assertReceiptUploadAllowed(input: {
  status: string;
  expiresAt: Date | string | null | undefined;
  now: Date;
}) {
  if (shouldExpireDeposit(input)) {
    throw new Error("This deposit request has expired.");
  }
  if (normalizeDepositStatus(input.status) !== "awaiting_payment") {
    throw new Error("That deposit request is not open for a receipt.");
  }
}

export function staffCanAccessClient(input: {
  role: string;
  staffUserId: string;
  clientAdminUserId: string | null;
  referredBy: string | null;
}) {
  if (input.role === "technician") return true;
  if (input.role !== "admin") return false;
  return input.clientAdminUserId === input.staffUserId || input.referredBy === input.staffUserId;
}

export function creditDepositOnce(input: { status: string; alreadyCredited: boolean }) {
  const status = normalizeDepositStatus(input.status);
  if (status === "confirmed" || input.alreadyCredited) {
    return { credit: false, duplicate: true, nextStatus: "confirmed" as const };
  }
  if (status !== "receipt_uploaded" && status !== "awaiting_payment") {
    throw new Error("That deposit is not ready to confirm.");
  }
  return { credit: true, duplicate: false, nextStatus: "confirmed" as const };
}

export function assertStaffConfirmAllowed(status: string) {
  if (normalizeDepositStatus(status) !== "receipt_uploaded") {
    throw new Error("Confirm a deposit only after the Client uploads a receipt.");
  }
}

export type PaymentDetailRow = {
  currency: string | null;
  methodId: string | null;
};

export type ClientPaymentFields = {
  bankName?: string | null;
  accountName?: string | null;
  accountNumber?: string | null;
  sortCode?: string | null;
  iban?: string | null;
  swift?: string | null;
  instructions?: string | null;
  methodName?: string | null;
  label?: string | null;
  details?: string | null;
};

export function formatClientPaymentDetails(fields: ClientPaymentFields) {
  const lines = [
    fields.methodName ? `Payment method: ${fields.methodName}` : "",
    fields.bankName ? `Bank name: ${fields.bankName}` : "",
    fields.accountName ? `Account name: ${fields.accountName}` : "",
    fields.accountNumber ? `Account number: ${fields.accountNumber}` : "",
    fields.sortCode ? `Sort code: ${fields.sortCode}` : "",
    fields.iban ? `IBAN: ${fields.iban}` : "",
    fields.swift ? `SWIFT: ${fields.swift}` : "",
    fields.instructions ? `Instructions: ${fields.instructions}` : "",
  ].filter(Boolean);
  if (lines.length > 0) return lines.join("\n");
  return (fields.details ?? "").trim();
}

export function paymentDetailsLabel(fields: ClientPaymentFields, currency: string) {
  return (fields.bankName || fields.label || `${currency.toUpperCase()} payment details`).trim();
}

/** Exact Client + currency match only. No other currency or general fallback. */
export function exactCurrencyPaymentDetails<T extends PaymentDetailRow>(rows: T[], currency: string): T | null {
  const code = currency.toUpperCase();
  return rows.find((row) => (row.currency ?? "").toUpperCase() === code) ?? null;
}

export function resolvePaymentDetails<T extends PaymentDetailRow>(
  rows: T[],
  currency: string,
  _methodId?: string,
): T | null {
  return exactCurrencyPaymentDetails(rows, currency);
}

export function pendingDepositsForCurrency<T extends { currency: string; status: string }>(
  rows: T[],
  currency: string,
) {
  const code = currency.toUpperCase();
  return rows.filter(
    (row) => row.currency.toUpperCase() === code && normalizeDepositStatus(row.status) === "awaiting_payment_details",
  );
}

export function openDepositsForPaymentAttach<
  T extends { currency: string; status: string; proofData?: string | null; proof_data?: string | null },
>(rows: T[], currency: string) {
  const code = currency.toUpperCase();
  return rows.filter((row) => {
    if (row.currency.toUpperCase() !== code) return false;
    if (row.proofData || row.proof_data) return false;
    const status = normalizeDepositStatus(row.status);
    return status === "awaiting_payment_details" || status === "awaiting_payment";
  });
}

export function isOpenDepositStatus(status: string) {
  const value = normalizeDepositStatus(status);
  return value === "awaiting_payment_details" || value === "awaiting_payment" || value === "receipt_uploaded";
}

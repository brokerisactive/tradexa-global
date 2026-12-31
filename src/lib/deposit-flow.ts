/** Pure rules for the Client Real-wallet deposit request flow. */

export const DEPOSIT_WINDOW_MS = 2 * 60 * 60 * 1000;

export const DEPOSIT_READY_MESSAGE =
  "This Deposit request is available for only 2 hours, payment should be completed within 2 Hours and upload the deposit receipt once payment is Completed.";

export const DEPOSIT_WAITING_MESSAGE =
  "System processing payment details. An Agent Account details will be available shortly, so you can make deposit. Once you get an agent account details ensure to make payment within the given period and upload payment receipt.";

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

export function planDepositWindow(input: { hasPaymentDetails: boolean; now: Date }) {
  if (input.hasPaymentDetails) {
    return {
      status: "awaiting_payment" as const,
      paymentWindowStartedAt: input.now,
      expiresAt: new Date(input.now.getTime() + DEPOSIT_WINDOW_MS),
    };
  }
  return {
    status: "awaiting_payment_details" as const,
    paymentWindowStartedAt: null,
    expiresAt: null,
  };
}

export function startWindowOnDetailsAttached(now: Date) {
  return {
    status: "awaiting_payment" as const,
    paymentWindowStartedAt: now,
    expiresAt: new Date(now.getTime() + DEPOSIT_WINDOW_MS),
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

export function resolvePaymentDetails<T extends PaymentDetailRow>(
  rows: T[],
  currency: string,
  methodId: string,
): T | null {
  const code = currency.toUpperCase();
  const exact = rows.find((row) => (row.currency ?? "").toUpperCase() === code && row.methodId === methodId);
  if (exact) return exact;
  const byCurrency = rows.find((row) => (row.currency ?? "").toUpperCase() === code && !row.methodId);
  if (byCurrency) return byCurrency;
  const byMethod = rows.find((row) => !row.currency && row.methodId === methodId);
  if (byMethod) return byMethod;
  return rows.find((row) => !row.currency && !row.methodId) ?? null;
}

export function isOpenDepositStatus(status: string) {
  const value = normalizeDepositStatus(status);
  return value === "awaiting_payment_details" || value === "awaiting_payment" || value === "receipt_uploaded";
}

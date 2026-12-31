import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEPOSIT_WINDOW_MS,
  assertReceiptUploadAllowed,
  assertStaffConfirmAllowed,
  creditDepositOnce,
  formatCountdown,
  planDepositWindow,
  remainingMs,
  resolvePaymentDetails,
  shouldExpireDeposit,
  staffCanAccessClient,
  startWindowOnDetailsAttached,
} from "./deposit-flow.ts";

describe("timer start logic", () => {
  it("starts the 2-hour window immediately when payment details already exist", () => {
    const now = new Date("2026-12-31T12:00:00.000Z");
    const plan = planDepositWindow({ hasPaymentDetails: true, now });
    assert.equal(plan.status, "awaiting_payment");
    assert.equal(plan.paymentWindowStartedAt?.toISOString(), now.toISOString());
    assert.equal(plan.expiresAt?.toISOString(), "2026-12-31T14:00:00.000Z");
    assert.equal(plan.expiresAt!.getTime() - now.getTime(), DEPOSIT_WINDOW_MS);
  });

  it("does not start the window when payment details are missing", () => {
    const now = new Date("2026-12-31T12:00:00.000Z");
    const plan = planDepositWindow({ hasPaymentDetails: false, now });
    assert.equal(plan.status, "awaiting_payment_details");
    assert.equal(plan.paymentWindowStartedAt, null);
    assert.equal(plan.expiresAt, null);
  });

  it("starts the window from the moment details are attached", () => {
    const attached = new Date("2026-12-31T15:30:00.000Z");
    const plan = startWindowOnDetailsAttached(attached);
    assert.equal(plan.status, "awaiting_payment");
    assert.equal(plan.paymentWindowStartedAt.toISOString(), attached.toISOString());
    assert.equal(plan.expiresAt.toISOString(), "2026-12-31T17:30:00.000Z");
  });

  it("computes remaining time from server timestamps so a refresh cannot reset it", () => {
    const expiresAt = "2026-12-31T14:00:00.000Z";
    const later = new Date("2026-12-31T13:15:04.000Z");
    assert.equal(remainingMs(expiresAt, later), 44 * 60 * 1000 + 56 * 1000);
    assert.equal(formatCountdown(remainingMs(expiresAt, later)), "00:44:56");
  });
});

describe("expiry enforcement", () => {
  it("expires an awaiting-payment request after expires_at", () => {
    assert.equal(
      shouldExpireDeposit({
        status: "awaiting_payment",
        expiresAt: "2026-12-31T14:00:00.000Z",
        now: new Date("2026-12-31T14:00:00.000Z"),
      }),
      true,
    );
  });

  it("does not expire a request that already has a receipt", () => {
    assert.equal(
      shouldExpireDeposit({
        status: "receipt_uploaded",
        expiresAt: "2026-12-31T14:00:00.000Z",
        now: new Date("2026-12-31T15:00:00.000Z"),
      }),
      false,
    );
  });

  it("rejects receipt uploads after expiry", () => {
    assert.throws(
      () =>
        assertReceiptUploadAllowed({
          status: "awaiting_payment",
          expiresAt: "2026-12-31T14:00:00.000Z",
          now: new Date("2026-12-31T14:00:01.000Z"),
        }),
      /expired/,
    );
  });

  it("allows a receipt upload inside the payment window", () => {
    assert.doesNotThrow(() =>
      assertReceiptUploadAllowed({
        status: "awaiting_payment",
        expiresAt: "2026-12-31T14:00:00.000Z",
        now: new Date("2026-12-31T13:59:59.000Z"),
      }),
    );
  });
});

describe("staff scoping", () => {
  it("lets TwinkleTechnician see every Client request", () => {
    assert.equal(
      staffCanAccessClient({
        role: "technician",
        staffUserId: "tech-1",
        clientAdminUserId: "admin-2",
        referredBy: "admin-2",
      }),
      true,
    );
  });

  it("lets an Admin act only on Clients who used their referrer code", () => {
    assert.equal(
      staffCanAccessClient({
        role: "admin",
        staffUserId: "admin-1",
        clientAdminUserId: "admin-1",
        referredBy: "admin-1",
      }),
      true,
    );
    assert.equal(
      staffCanAccessClient({
        role: "admin",
        staffUserId: "admin-1",
        clientAdminUserId: "admin-2",
        referredBy: "admin-2",
      }),
      false,
    );
  });

  it("blocks Clients from staff deposit actions", () => {
    assert.equal(
      staffCanAccessClient({
        role: "client",
        staffUserId: "client-1",
        clientAdminUserId: "admin-1",
        referredBy: "admin-1",
      }),
      false,
    );
  });
});

describe("idempotent crediting", () => {
  it("credits once after a receipt is uploaded", () => {
    const first = creditDepositOnce({ status: "receipt_uploaded", alreadyCredited: false });
    assert.equal(first.credit, true);
    assert.equal(first.nextStatus, "confirmed");
    const second = creditDepositOnce({ status: "confirmed", alreadyCredited: true });
    assert.equal(second.credit, false);
    assert.equal(second.duplicate, true);
  });

  it("never credits an unconfirmed deposit", () => {
    assert.throws(() => creditDepositOnce({ status: "awaiting_payment_details", alreadyCredited: false }));
    assert.throws(() => creditDepositOnce({ status: "expired", alreadyCredited: false }));
    assert.throws(() => creditDepositOnce({ status: "rejected", alreadyCredited: false }));
  });

  it("requires a receipt before staff confirmation", () => {
    assert.throws(() => assertStaffConfirmAllowed("awaiting_payment"), /receipt/);
    assert.doesNotThrow(() => assertStaffConfirmAllowed("receipt_uploaded"));
  });
});

describe("payment detail fallback", () => {
  const rows = [
    { currency: "USD", methodId: "pm-bank-transfer", label: "USD bank" },
    { currency: "USD", methodId: null, label: "USD general" },
    { currency: null, methodId: null, label: "Client general" },
  ];

  it("prefers currency and method, then currency, then Client general details", () => {
    assert.equal(resolvePaymentDetails(rows, "USD", "pm-bank-transfer")?.label, "USD bank");
    assert.equal(resolvePaymentDetails(rows, "USD", "pm-agent-cash")?.label, "USD general");
    assert.equal(resolvePaymentDetails(rows, "EUR", "pm-bank-transfer")?.label, "Client general");
  });
});

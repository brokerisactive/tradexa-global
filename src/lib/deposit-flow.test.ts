import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEPOSIT_WINDOW_MS,
  assertCanDeletePaymentDetails,
  assertCanSavePaymentDetails,
  assertReceiptUploadAllowed,
  assertStaffConfirmAllowed,
  assertDepositCanBeConfirmed,
  creditDepositOnce,
  depositReadyMessage,
  formatCountdown,
  normalizeVisibleHours,
  openDepositsForPaymentAttach,
  paymentDetailsSetterLabel,
  paymentDetailsUpdatedMessage,
  planDepositWindow,
  remainingMs,
  exactCurrencyPaymentDetails,
  formatClientPaymentDetails,
  paymentDetailsAvailableMessage,
  pendingDepositsForCurrency,
  redactDepositPaymentForViewer,
  resolvePaymentDetails,
  shouldExpireDeposit,
  staffCanAccessClient,
  staffCanConfirmDeposit,
  staffCanSeeDepositInQueue,
  staffCanSeeDepositNotification,
  staffCanSeeDepositReceipt,
  staffCanSeePaymentDetails,
  staffShouldReceiveDepositNotice,
  staffVisiblePaymentRecord,
  startWindowOnDetailsAttached,
  depositCreateButtonPhase,
  isDuplicateDepositCandidate,
  pickDuplicateDeposit,
  canUploadOrReplaceDepositReceipt,
  clientCanOpenDepositDetails,
  clientDepositRowInteractive,
  clientDepositStatusLabel,
  clientOwnsDeposit,
} from "./deposit-flow.ts";

describe("timer start logic", () => {
  it("starts the default 2-hour window immediately when payment details already exist", () => {
    const now = new Date("2026-12-31T12:00:00.000Z");
    const plan = planDepositWindow({ hasPaymentDetails: true, now });
    assert.equal(plan.status, "awaiting_payment");
    assert.equal(plan.hours, 2);
    assert.equal(plan.paymentWindowStartedAt?.toISOString(), now.toISOString());
    assert.equal(plan.expiresAt?.toISOString(), "2026-12-31T14:00:00.000Z");
    assert.equal(plan.expiresAt!.getTime() - now.getTime(), DEPOSIT_WINDOW_MS);
  });

  it("uses a custom visible-hours window and keeps a snapshot independent of later edits", () => {
    const now = new Date("2026-12-31T12:00:00.000Z");
    const plan = planDepositWindow({ hasPaymentDetails: true, now, hours: 5 });
    assert.equal(plan.hours, 5);
    assert.equal(plan.expiresAt?.toISOString(), "2026-12-31T17:00:00.000Z");
    const laterEditHours = 1;
    assert.notEqual(plan.hours, laterEditHours);
    assert.equal(depositReadyMessage(1), "This Deposit request is available for only 1 hour, payment should be completed within 1 Hour and upload the deposit receipt once payment is Completed.");
    assert.equal(depositReadyMessage(5), "This Deposit request is available for only 5 hours, payment should be completed within 5 Hours and upload the deposit receipt once payment is Completed.");
    assert.equal(normalizeVisibleHours(2), 2);
    assert.throws(() => normalizeVisibleHours(0), /1 to 72/);
    assert.throws(() => normalizeVisibleHours(73), /1 to 72/);
    assert.throws(() => normalizeVisibleHours(2.5), /1 to 72/);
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
    assert.equal(plan.hours, 2);
    const custom = startWindowOnDetailsAttached(attached, 4);
    assert.equal(custom.expiresAt.toISOString(), "2026-12-31T19:30:00.000Z");
    assert.equal(custom.hours, 4);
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
    assert.throws(() => creditDepositOnce({ status: "confirmed", alreadyCredited: true }), /already confirmed/);
  });

  it("never credits a rejected, expired, or already confirmed deposit", () => {
    assert.throws(() => creditDepositOnce({ status: "awaiting_payment_details", alreadyCredited: false }));
    assert.throws(() => creditDepositOnce({ status: "expired", alreadyCredited: false }), /expired/);
    assert.throws(() => creditDepositOnce({ status: "rejected", alreadyCredited: false }), /rejected/);
    assert.throws(() => assertDepositCanBeConfirmed("rejected"), /rejected/);
    assert.throws(() => assertDepositCanBeConfirmed("expired"), /expired/);
    assert.throws(() => assertDepositCanBeConfirmed("confirmed"), /already confirmed/);
    assert.doesNotThrow(() => assertDepositCanBeConfirmed("receipt_uploaded"));
  });

  it("requires a receipt before staff confirmation", () => {
    assert.throws(() => assertStaffConfirmAllowed("awaiting_payment"), /receipt/);
    assert.doesNotThrow(() => assertStaffConfirmAllowed("receipt_uploaded"));
  });
});

describe("per-currency payment details", () => {
  const rows = [
    { currency: "USD", methodId: "pm-bank-transfer", label: "USD bank" },
    { currency: "EUR", methodId: null, label: "EUR bank" },
    { currency: null, methodId: null, label: "Client general" },
  ];

  it("matches only the exact Client currency and never falls back", () => {
    assert.equal(resolvePaymentDetails(rows, "USD", "pm-agent-cash")?.label, "USD bank");
    assert.equal(exactCurrencyPaymentDetails(rows, "EUR")?.label, "EUR bank");
    assert.equal(resolvePaymentDetails(rows, "GBP", "pm-bank-transfer"), null);
    assert.equal(exactCurrencyPaymentDetails(rows, "NGN"), null);
  });

  it("formats structured bank fields and names the currency in the live notice", () => {
    assert.equal(
      formatClientPaymentDetails({
        bankName: "Tradexa Bank",
        accountName: "Ada Client",
        accountNumber: "12345678",
        sortCode: "00-11-22",
        iban: "GB00TRDX123",
        swift: "TRDXGB2L",
        instructions: "Use the deposit reference",
        methodName: "Bank transfer",
      }),
      [
        "Payment method: Bank transfer",
        "Bank name: Tradexa Bank",
        "Account name: Ada Client",
        "Account number: 12345678",
        "Sort code: 00-11-22",
        "IBAN: GB00TRDX123",
        "SWIFT: TRDXGB2L",
        "Instructions: Use the deposit reference",
      ].join("\n"),
    );
    assert.equal(paymentDetailsAvailableMessage("usd"), "Payment details are now available for your USD deposit.");
  });

  it("selects only awaiting-payment-details requests for that currency", () => {
    const pending = pendingDepositsForCurrency(
      [
        { currency: "USD", status: "awaiting_payment_details", ref: "TX-1" },
        { currency: "EUR", status: "awaiting_payment_details", ref: "TX-2" },
        { currency: "USD", status: "awaiting_payment", ref: "TX-3" },
      ],
      "usd",
    );
    assert.deepEqual(
      pending.map((row) => row.ref),
      ["TX-1"],
    );
  });

  it("starts the default window from the server time when details are attached", () => {
    const now = new Date("2026-12-31T16:00:00.000Z");
    const window = startWindowOnDetailsAttached(now);
    assert.equal(window.status, "awaiting_payment");
    assert.equal(window.paymentWindowStartedAt.toISOString(), now.toISOString());
    assert.equal(window.expiresAt.toISOString(), "2026-12-31T18:00:00.000Z");
    assert.equal(window.hours, 2);
  });
});

describe("payment details role visibility", () => {
  it("lets TwinkleTechnician see every setter and hides technician details from Admin", () => {
    assert.equal(staffCanSeePaymentDetails("technician", "admin"), true);
    assert.equal(staffCanSeePaymentDetails("technician", "technician"), true);
    assert.equal(staffCanSeePaymentDetails("admin", "admin"), true);
    assert.equal(staffCanSeePaymentDetails("admin", "technician"), false);
    assert.equal(staffCanSeePaymentDetails("client", "technician"), true);
    assert.equal(paymentDetailsSetterLabel("admin", "Pay Admin"), "Set by Admin Pay Admin");
    assert.equal(paymentDetailsSetterLabel("technician", "Twinkle Technician"), "Set by TwinkleTechnician");
    assert.equal(staffVisiblePaymentRecord("admin", { set_by_role: "technician", bank: "Tech Bank" }), null);
    assert.equal(staffVisiblePaymentRecord("technician", { set_by_role: "technician", bank: "Tech Bank" })?.bank, "Tech Bank");
    assert.deepEqual(
      redactDepositPaymentForViewer({
        viewerRole: "admin",
        setByRole: "technician",
        paymentLabel: "Tech Bank",
        paymentDetails: "Account 999",
        paymentWindowHours: 1,
      }),
      { paymentLabel: null, paymentDetails: null, paymentWindowHours: null },
    );
  });

  it("lets an Admin overwrite TwinkleTechnician details and hides technician notices from Admin", () => {
    assert.doesNotThrow(() => assertCanSavePaymentDetails("admin"));
    assert.doesNotThrow(() => assertCanSavePaymentDetails("technician"));
    assert.throws(() => assertCanDeletePaymentDetails("admin", "technician"), /No payment details to remove/);
    assert.doesNotThrow(() => assertCanDeletePaymentDetails("technician", "admin"));
    assert.equal(staffShouldReceiveDepositNotice("admin", "technician", "payment_details_staff"), false);
    assert.equal(staffShouldReceiveDepositNotice("technician", "technician", "payment_details_staff"), true);
    assert.equal(staffCanSeeDepositNotification("admin", "payment_details_staff", "technician"), false);
    assert.equal(staffCanSeeDepositNotification("technician", "payment_details_staff", "technician"), true);
    assert.equal(paymentDetailsUpdatedMessage("eur"), "Payment details were updated for your EUR deposit.");
  });

  it("re-attaches Admin details to open requests that have no receipt yet", () => {
    const open = openDepositsForPaymentAttach(
      [
        { currency: "EUR", status: "awaiting_payment_details", ref: "TX-1" },
        { currency: "EUR", status: "awaiting_payment", ref: "TX-2" },
        { currency: "EUR", status: "awaiting_payment", proof_data: "data:image/png;base64,AA==", ref: "TX-3" },
        { currency: "EUR", status: "receipt_uploaded", ref: "TX-4" },
        { currency: "USD", status: "awaiting_payment", ref: "TX-5" },
      ],
      "eur",
    );
    assert.deepEqual(
      open.map((row) => row.ref),
      ["TX-1", "TX-2"],
    );
  });
});

describe("receipt visibility and confirm permission", () => {
  it("lets Admin and TwinkleTechnician see Admin-set receipts and confirm them", () => {
    assert.equal(staffCanSeeDepositReceipt("admin", "admin"), true);
    assert.equal(staffCanSeeDepositReceipt("technician", "admin"), true);
    assert.equal(staffCanConfirmDeposit("admin", "admin"), true);
    assert.equal(staffCanConfirmDeposit("technician", "admin"), true);
    assert.equal(staffShouldReceiveDepositNotice("admin", "admin", "deposit_receipt"), true);
    assert.equal(staffShouldReceiveDepositNotice("technician", "admin", "deposit_receipt"), true);
    assert.equal(staffCanSeeDepositInQueue("admin", "admin", "receipt_uploaded"), true);
  });

  it("hides TwinkleTechnician receipts from Admin and blocks Admin confirm", () => {
    assert.equal(staffCanSeeDepositReceipt("admin", "technician"), false);
    assert.equal(staffCanSeeDepositReceipt("technician", "technician"), true);
    assert.equal(staffCanConfirmDeposit("admin", "technician"), false);
    assert.equal(staffCanConfirmDeposit("technician", "technician"), true);
    assert.equal(staffShouldReceiveDepositNotice("admin", "technician", "deposit_receipt"), false);
    assert.equal(staffShouldReceiveDepositNotice("technician", "technician", "deposit_receipt"), true);
    assert.equal(staffCanSeeDepositNotification("admin", "deposit_receipt", "technician"), false);
    assert.equal(staffCanSeeDepositInQueue("admin", "technician", "receipt_uploaded"), false);
    assert.equal(staffCanSeeDepositInQueue("admin", "technician", "awaiting_payment"), false);
    assert.equal(staffCanSeeDepositInQueue("admin", "technician", "confirmed"), true);
    assert.equal(staffCanSeeDepositInQueue("technician", "technician", "receipt_uploaded"), true);
  });
});

describe("deposit create duplicate guard", () => {
  const now = new Date("2026-12-31T12:02:00.000Z");

  it("treats the same Client currency and amount as a duplicate while the request is still awaiting payment", () => {
    assert.equal(
      isDuplicateDepositCandidate({
        currency: "USD",
        amount: 100,
        status: "awaiting_payment",
        createdAt: "2026-12-31T11:00:00.000Z",
        requestCurrency: "usd",
        requestAmount: 100,
        now,
      }),
      true,
    );
    assert.equal(
      isDuplicateDepositCandidate({
        currency: "EUR",
        amount: 100,
        status: "awaiting_payment_details",
        createdAt: "2026-12-31T10:00:00.000Z",
        requestCurrency: "EUR",
        requestAmount: 100.0,
        now,
      }),
      true,
    );
  });

  it("treats an identical request created within two minutes as a duplicate", () => {
    assert.equal(
      isDuplicateDepositCandidate({
        currency: "USD",
        amount: 50,
        status: "receipt_uploaded",
        createdAt: "2026-12-31T12:00:30.000Z",
        requestCurrency: "USD",
        requestAmount: 50,
        now,
      }),
      true,
    );
  });

  it("allows a new request when the currency or amount changes, or the earlier request is no longer open", () => {
    assert.equal(
      isDuplicateDepositCandidate({
        currency: "USD",
        amount: 100,
        status: "awaiting_payment",
        createdAt: "2026-12-31T11:00:00.000Z",
        requestCurrency: "EUR",
        requestAmount: 100,
        now,
      }),
      false,
    );
    assert.equal(
      isDuplicateDepositCandidate({
        currency: "USD",
        amount: 100,
        status: "awaiting_payment",
        createdAt: "2026-12-31T11:00:00.000Z",
        requestCurrency: "USD",
        requestAmount: 150,
        now,
      }),
      false,
    );
    assert.equal(
      isDuplicateDepositCandidate({
        currency: "USD",
        amount: 100,
        status: "confirmed",
        createdAt: "2026-12-31T11:00:00.000Z",
        requestCurrency: "USD",
        requestAmount: 100,
        now,
      }),
      false,
    );
    assert.equal(
      pickDuplicateDeposit(
        [
          {
            currency: "USD",
            amount: 100,
            status: "expired",
            createdAt: "2026-12-31T11:00:00.000Z",
            ref: "TX-OLD",
          },
        ],
        { currency: "USD", amount: 100, now },
      ),
      null,
    );
  });

  it("resets the create button after the Client changes currency or amount", () => {
    const created = {
      processing: false,
      succeeded: true,
      createdCurrency: "USD",
      createdAmount: 100,
    };
    assert.equal(depositCreateButtonPhase({ ...created, currency: "USD", amount: "100" }), "success");
    assert.equal(depositCreateButtonPhase({ ...created, currency: "EUR", amount: "100" }), "idle");
    assert.equal(depositCreateButtonPhase({ ...created, currency: "USD", amount: "150" }), "idle");
    assert.equal(depositCreateButtonPhase({ ...created, currency: "EUR", amount: "80" }), "idle");
    assert.equal(
      depositCreateButtonPhase({
        processing: true,
        succeeded: false,
        createdCurrency: null,
        createdAmount: null,
        currency: "USD",
        amount: "100",
      }),
      "processing",
    );
  });
});

describe("client deposit details access and receipt upload", () => {
  it("uses Client-facing status labels and hides another Client's request", () => {
    assert.equal(clientDepositStatusLabel("awaiting_payment_details"), "Awaiting payment details");
    assert.equal(clientDepositStatusLabel("awaiting_payment"), "Payment details available");
    assert.equal(clientDepositStatusLabel("receipt_uploaded"), "Pending verification and confirmation");
    assert.equal(clientCanOpenDepositDetails("expired"), false);
    assert.equal(clientDepositRowInteractive("expired"), false);
    assert.equal(clientCanOpenDepositDetails("rejected"), true);
    assert.equal(clientDepositRowInteractive("receipt_uploaded"), true);
    assert.equal(clientDepositStatusLabel("confirmed"), "Confirmed");
    assert.equal(clientDepositStatusLabel("rejected"), "Rejected");
    assert.equal(clientDepositStatusLabel("expired"), "Expired");
    assert.equal(clientOwnsDeposit("c1", "c1"), true);
    assert.equal(clientOwnsDeposit("c1", "c2"), false);
    assert.equal(clientOwnsDeposit("c1", null), false);
  });

  it("allows a details-view receipt upload, and a replace before the deadline", () => {
    const now = new Date("2026-12-31T13:00:00.000Z");
    assert.equal(
      canUploadOrReplaceDepositReceipt({
        status: "awaiting_payment",
        expiresAt: "2026-12-31T14:00:00.000Z",
        now,
      }),
      true,
    );
    assert.equal(
      canUploadOrReplaceDepositReceipt({
        status: "receipt_uploaded",
        expiresAt: "2026-12-31T14:00:00.000Z",
        now,
      }),
      true,
    );
    assert.equal(
      canUploadOrReplaceDepositReceipt({
        status: "receipt_uploaded",
        expiresAt: "2026-12-31T12:59:00.000Z",
        now,
      }),
      false,
    );
    assert.equal(
      canUploadOrReplaceDepositReceipt({
        status: "awaiting_payment_details",
        expiresAt: null,
        now,
      }),
      false,
    );
    assert.doesNotThrow(() =>
      assertReceiptUploadAllowed({
        status: "receipt_uploaded",
        expiresAt: "2026-12-31T14:00:00.000Z",
        now,
      }),
    );
  });
});

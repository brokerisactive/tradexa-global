import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  clientDepositConfirmedEmailHtml,
  clientDepositReceiptEmailHtml,
  clientDepositRejectedEmailHtml,
} from "./deposit-mail.server.ts";

function read(path: string) {
  return readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
}

describe("client deposit details access and upload path", () => {
  it("returns 404 when a Client opens another Client's deposit request", () => {
    const server = read("src/lib/deposit.server.ts");
    const api = read("src/routes/api/deposits/$depositId.ts");
    const details = read("src/components/customer-deposit-details.tsx");
    assert.match(server, /clientOwnsDeposit\(clientId, row\.client_id\)/);
    assert.match(server, /Unknown deposit request/);
    assert.match(api, /status: 404/);
    assert.match(api, /getClientDeposit\(viewer\.clientId, params\.depositId\)/);
    assert.match(details, /Deposit request not found/);
    assert.equal(details.includes("setByRole"), false);
    assert.equal(details.includes("TwinkleTechnician"), false);
    assert.equal(details.includes("Set by Admin"), false);
  });

  it("uploads a receipt from the details view through the existing proof endpoint", () => {
    const details = read("src/components/customer-deposit-details.tsx");
    const list = read("src/components/customer-deposit.tsx");
    assert.match(details, /uploadDepositProof/);
    assert.match(details, /deposit\.proofUrl/);
    assert.match(details, /Replace deposit receipt/);
    assert.match(list, /\/dashboard\/deposit\/\$reference/);
    assert.match(list, /ChevronRight/);
  });

  it("keeps expired Client rows non-clickable and refuses to open them on the server", () => {
    const list = read("src/components/customer-deposit.tsx");
    const server = read("src/lib/deposit.server.ts");
    assert.match(list, /clientDepositRowInteractive\(row\.status\)/);
    assert.match(list, /aria-disabled="true"/);
    assert.match(list, /Create another deposit request|Create deposit request/);
    assert.match(server, /clientCanOpenDepositDetails\(view\.status\)/);
    assert.match(server, /clientCanOpenDepositDetails\(current\.status\)/);
  });

  it("emails the Client on receipt upload, confirmation, and rejection", () => {
    const server = read("src/lib/deposit.server.ts");
    const mail = read("src/lib/deposit-mail.server.ts");
    assert.match(mail, /Payment receipt received – pending verification and confirmation/);
    assert.match(mail, /Payment confirmed/);
    assert.match(mail, /Open My Wallet/);
    assert.match(mail, /Reason:/);
    assert.match(server, /Payment receipt received – pending verification and confirmation/);
    assert.match(server, /subject: "Payment confirmed"/);
    assert.match(server, /availableBalance/);
    assert.match(server, /creditAvailable\(deposit\.client_id, deposit\.currency, num\(deposit\.amount\)\)/);
    assert.match(server, /idempotencyKey: key/);
    assert.match(server, /clientDepositRejectedEmailHtml/);
    assert.match(server, /assertDepositCanBeConfirmed\(deposit\.status\)/);
    assert.match(server, /A rejected deposit cannot be confirmed|assertDepositCanBeConfirmed/);
    assert.match(server, /status in \('awaiting_payment_details', 'awaiting_payment', 'receipt_uploaded', 'pending'\)/);
    const receipt = clientDepositReceiptEmailHtml({
      ref: "TX-1",
      currency: "EUR",
      amount: 75,
      uploadedAt: "2026-12-31T13:00:00.000Z",
      link: "https://example.test/dashboard/deposit/TX-1",
    });
    assert.match(receipt, /Payment receipt received – pending verification and confirmation/);
    assert.match(receipt, /TX-1/);
    assert.match(receipt, /EUR/);
    assert.match(receipt, /75/);
    assert.match(receipt, /2026-12-31T13:00:00.000Z/);
    const confirmed = clientDepositConfirmedEmailHtml({
      ref: "TX-1",
      currency: "EUR",
      amount: 75,
      availableBalance: 175,
      walletLink: "https://example.test/dashboard/wallet",
    });
    assert.match(confirmed, /Payment confirmed/);
    assert.match(confirmed, /Amount credited: 75/);
    assert.match(confirmed, /New available balance: EUR 175/);
    assert.match(confirmed, /\/dashboard\/wallet/);
    const rejected = clientDepositRejectedEmailHtml({
      ref: "TX-2",
      currency: "USD",
      amount: 40,
      reason: "Unreadable receipt",
      link: "https://example.test/dashboard/deposit/TX-2",
    });
    assert.match(rejected, /Unreadable receipt/);
  });
});

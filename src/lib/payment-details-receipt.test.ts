import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  staffCanConfirmDeposit,
  staffCanSeeDepositInQueue,
  staffCanSeeDepositNotification,
  staffCanSeeDepositReceipt,
  staffShouldReceiveDepositNotice,
} from "./deposit-flow.ts";

function read(path: string) {
  return readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
}

describe("deposit receipt visibility", () => {
  it("notifies and authorizes both roles when Admin set the attached details", () => {
    assert.equal(staffCanSeeDepositReceipt("admin", "admin"), true);
    assert.equal(staffCanSeeDepositReceipt("technician", "admin"), true);
    assert.equal(staffCanConfirmDeposit("admin", "admin"), true);
    assert.equal(staffShouldReceiveDepositNotice("admin", "admin", "deposit_receipt"), true);
    assert.equal(staffCanSeeDepositNotification("admin", "deposit_receipt", "admin"), true);
  });

  it("keeps TwinkleTechnician receipts, notices, and confirm actions away from Admin", () => {
    assert.equal(staffCanSeeDepositReceipt("admin", "technician"), false);
    assert.equal(staffCanConfirmDeposit("admin", "technician"), false);
    assert.equal(staffShouldReceiveDepositNotice("admin", "technician", "deposit_receipt"), false);
    assert.equal(staffCanSeeDepositNotification("admin", "deposit_receipt", "technician"), false);
    assert.equal(staffCanSeeDepositInQueue("admin", "technician", "receipt_uploaded"), false);
    assert.equal(staffCanSeeDepositReceipt("technician", "technician"), true);
    assert.equal(staffCanConfirmDeposit("technician", "technician"), true);
  });

  it("enforces receipt access on the server and authorized endpoint", () => {
    const server = read("src/lib/deposit.server.ts");
    assert.match(server, /staffCanSeeDepositReceipt\(viewer\.role, row\.payment_details_set_by_role\)/);
    assert.match(server, /staffCanConfirmDeposit\(input\.actor\.role, deposit\.payment_details_set_by_role\)/);
    assert.match(server, /staffCanConfirmDeposit\(actor\.role, deposit\.payment_details_set_by_role\)/);
    assert.match(server, /setByRole: row\.payment_details_set_by_role/);
    const route = read("src/routes/api/deposits/$depositId/receipt.ts");
    assert.match(route, /loadAuthorizedDepositReceipt/);
    assert.equal(route.includes("proof_data"), false);
  });
});

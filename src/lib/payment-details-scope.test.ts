import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

function read(path: string) {
  return readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
}

describe("payment details server scoping", () => {
  it("scopes staff save, list, and delete through assertStaffScope", () => {
    const server = read("src/lib/deposit.server.ts");
    assert.match(server, /export async function saveClientPaymentDetails[\s\S]*assertStaffScope/);
    assert.match(server, /export async function deleteClientPaymentDetails[\s\S]*assertStaffScope/);
    assert.match(server, /export async function listManagedClientPaymentDetails[\s\S]*assertStaffScope/);
    assert.match(server, /assertCanSavePaymentDetails/);
    assert.match(server, /staffVisiblePaymentRecord/);
    assert.match(server, /staffCanSeeDepositInQueue/);
    assert.match(server, /staffCanConfirmDeposit/);
    assert.match(server, /loadAuthorizedDepositReceipt/);
    assert.match(server, /toView\(row, now, viewer\.role\)/);
    assert.equal(server.includes("proofData: row.proof_data"), false);
  });

  it("serves receipts through an authorized endpoint", () => {
    const route = read("src/routes/api/deposits/$depositId/receipt.ts");
    assert.match(route, /loadAuthorizedDepositReceipt/);
    assert.match(route, /getSession/);
    const finance = read("src/components/admin-finance.tsx");
    assert.equal(finance.includes("proof_data"), false);
    assert.match(finance, /proof_url/);
  });

  it("lets a Client read only their own currency details", () => {
    const functions = read("src/lib/finance.functions.ts");
    const own = functions.slice(functions.indexOf("export const getOwnCurrencyPaymentDetails"));
    assert.match(own, /clientIdOf\(viewer\)/);
    assert.equal(/data\.clientId/.test(own.slice(0, 500)), false);
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyWalletAction, cleanWalletAction, cleanWalletNote } from "./admin-wallet.ts";

describe("applyWalletAction", () => {
  it("credits a real wallet", () => {
    assert.deepEqual(applyWalletAction(100, "credit", 25.5), { next: 125.5, delta: 25.5 });
  });

  it("debits without going negative", () => {
    assert.deepEqual(applyWalletAction(80, "debit", 30), { next: 50, delta: -30 });
    assert.throws(() => applyWalletAction(20, "debit", 20.01), /below zero/);
  });

  it("sets a balance, including zero", () => {
    assert.deepEqual(applyWalletAction(40, "set", 0), { next: 0, delta: -40 });
    assert.deepEqual(applyWalletAction(40, "set", 40), { next: 40, delta: 0 });
    assert.throws(() => applyWalletAction(40, "set", -1), /below zero/);
  });

  it("rejects empty credits and unknown actions", () => {
    assert.throws(() => applyWalletAction(10, "credit", 0), /greater than zero/);
    assert.throws(() => cleanWalletAction("wire"), /credit, debit, or set/);
  });

  it("trims an optional note", () => {
    assert.equal(cleanWalletNote("  funded   by desk  "), "funded by desk");
    assert.equal(cleanWalletNote("   "), null);
  });
});

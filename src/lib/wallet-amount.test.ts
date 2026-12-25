import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { currencyAmountParts, formatWalletAmount, walletBookKind, walletSignClass } from "./wallet-amount.ts";

describe("wallet amount styling", () => {
  it("uses blue for Demo and green for Real", () => {
    assert.equal(walletSignClass("demo"), "text-demo-sign");
    assert.equal(walletSignClass("real"), "text-real-sign");
    assert.equal(walletBookKind("demo"), "demo");
    assert.equal(walletBookKind("real"), "real");
  });

  it("keeps the currency sign as its own part", () => {
    const parts = currencyAmountParts(1234.5, "USD");
    assert.equal(parts.some((part) => part.type === "currency" && part.value.includes("$")), true);
    assert.equal(formatWalletAmount(1234.5, "USD"), "$1,234.50");
    assert.match(formatWalletAmount(10, "EUR"), /€/);
    assert.match(formatWalletAmount(10, "NGN"), /₦|NGN/);
  });
});

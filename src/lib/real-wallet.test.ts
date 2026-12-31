import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  allowedRealCurrencies,
  applyNonUsdTransfer,
  assertAllowedRealCurrency,
  assertMatchingTransferCurrency,
  planRealWalletAction,
  previewWalletConversion,
} from "./real-wallet.ts";

describe("Real wallet currencies", () => {
  it("lists USD, EUR, GBP, and a distinct local currency", () => {
    assert.deepEqual(allowedRealCurrencies("NGN"), ["USD", "EUR", "GBP", "NGN"]);
    assert.deepEqual(allowedRealCurrencies("USD"), ["USD", "EUR", "GBP"]);
    assert.deepEqual(allowedRealCurrencies("EUR"), ["USD", "EUR", "GBP"]);
  });

  it("rejects a currency that is not one of the customer's four wallet currencies", () => {
    assert.equal(assertAllowedRealCurrency("eur", "NGN"), "EUR");
    assert.throws(() => assertAllowedRealCurrency("JPY", "NGN"), /wallet currencies/);
    assert.throws(() => assertAllowedRealCurrency("NGN", "USD"), /wallet currencies/);
  });

  it("creates a missing currency row when crediting", () => {
    const plan = planRealWalletAction(null, "credit", 250);
    assert.equal(plan.created, true);
    assert.equal(plan.current, 0);
    assert.equal(plan.next, 250);
    assert.equal(plan.delta, 250);
  });

  it("protects debit and set from taking a currency below zero", () => {
    assert.throws(() => planRealWalletAction(40, "debit", 40.01), /below zero/);
    assert.throws(() => planRealWalletAction(null, "debit", 1), /below zero/);
    assert.throws(() => planRealWalletAction(10, "set", -1), /below zero/);
    assert.deepEqual(planRealWalletAction(80, "debit", 30), {
      created: false,
      current: 80,
      next: 50,
      delta: -30,
    });
  });

  it("converts a non-USD balance at the quoted rate", () => {
    const preview = previewWalletConversion("EUR", "NGN", 100, 1600);
    assert.equal(preview.from, "EUR");
    assert.equal(preview.to, "NGN");
    assert.equal(preview.destinationAmount, 160000);
  });

  it("transfers a non-USD wallet balance only to a matching MT5 currency", () => {
    assert.doesNotThrow(() => assertMatchingTransferCurrency("EUR", "EUR"));
    assert.throws(() => assertMatchingTransferCurrency("EUR", "USD"), /must match/);
    assert.equal(applyNonUsdTransfer(250, 40), 210);
    assert.throws(() => applyNonUsdTransfer(20, 40), /Not enough available balance/);
  });
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { canWithdraw, assertFinancialAction } from "./account-permissions.ts";
import { localCurrencyFor, walletCurrencies } from "./currency.ts";
import { convertAmount, makeLedgerRef } from "./ledger-ref.ts";

test("local currency follows country and avoids duplicate USD EUR GBP buckets", () => {
  assert.equal(localCurrencyFor("Nigeria", "234"), "NGN");
  assert.equal(localCurrencyFor("Kenya", null), "KES");
  assert.equal(localCurrencyFor("Canada", "1"), "CAD");
  assert.equal(localCurrencyFor("Egypt", "20"), "EGP");
  assert.deepEqual(walletCurrencies("NGN"), ["USD", "EUR", "GBP", "NGN"]);
  assert.deepEqual(walletCurrencies("USD"), ["USD", "EUR", "GBP"]);
});

test("withdrawals stay locked until verification is approved", () => {
  assert.equal(canWithdraw("pending", "active"), false);
  assert.equal(canWithdraw("rejected", "active"), false);
  assert.equal(canWithdraw("approved", "active"), true);
  assert.throws(() => assertFinancialAction("withdraw", "pending", "active"));
});

test("restricted accounts cannot open trades or withdraw", () => {
  assert.throws(() => assertFinancialAction("trade", "approved", "restricted"));
  assert.throws(() => assertFinancialAction("withdraw", "approved", "restricted"));
  assert.doesNotThrow(() => assertFinancialAction("close", "approved", "restricted"));
});

test("ledger references and conversion math stay stable", () => {
  const ref = makeLedgerRef(new Date("2026-12-23T00:00:00Z"), 0.123456);
  assert.match(ref, /^TX-20261223-[A-Z0-9]{6}$/);
  assert.equal(convertAmount(100, 1.25), 125);
});

test("suspended and closed accounts block financial actions", () => {
  assert.throws(() => assertFinancialAction("deposit", "approved", "suspended"));
  assert.throws(() => assertFinancialAction("transfer", "approved", "closed"));
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  DEMO_DEPOSIT_BLOCKED,
  assertDepositWallet,
  assertWithdrawalSource,
  clientFacingTradingAccounts,
  clientFacingTrades,
  signalTradeEffects,
} from "./demo-isolation.ts";

function read(path: string) {
  return readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
}

describe("Demo stays on the Client Dashboard", () => {
  it("shows Demo balance, reset, positions, and Demo trade history on the Dashboard", () => {
    const dashboard = read("src/components/customer-dashboard.tsx");
    assert.match(dashboard, /Demo account/);
    assert.match(dashboard, /Reset demo balance/);
    assert.match(dashboard, /Demo trades/);
    assert.match(dashboard, /data\.demo/);
    assert.match(dashboard, /holding\.wallet/);
  });

  it("hides Demo from other Client pages, pickers, and the trading desk", () => {
    const wallet = read("src/components/customer-wallet.tsx");
    const accounts = read("src/components/customer-accounts.tsx");
    const deposit = read("src/components/customer-deposit.tsx");
    const withdraw = read("src/components/customer-withdraw.tsx");
    const transactions = read("src/components/customer-transactions.tsx");
    const desk = read("src/components/desk.tsx");
    const deskRoute = read("src/routes/desk.tsx");

    assert.equal(/\bDemo\b/.test(wallet), false);
    assert.equal(/\bDemo\b/.test(accounts), false);
    assert.equal(/Reset demo/.test(accounts), false);
    assert.equal(/<option value="demo">/.test(accounts), false);
    assert.equal(/<option value="standard">/.test(accounts), false);
    assert.match(accounts, /Currency/);
    assert.match(accounts, /Leverage/);
    assert.match(accounts, /1:100/);
    assert.match(accounts, /Real accounts fund from My Wallet/);
    assert.match(accounts, /Opening deposit/);
    assert.match(accounts, /Available:/);
    assert.equal(/\bDemo\b/.test(deposit), false);
    assert.equal(/\bDemo\b/.test(withdraw), false);
    assert.equal(/\bDemo\b/.test(transactions), false);
    assert.match(desk, /clientChrome \? "real"/);
    assert.match(desk, /!clientChrome/);
    assert.match(deskRoute, /initialWallet="real"/);
  });

  it("lets Forex Signals trade Demo or Real even though Demo is hidden elsewhere", () => {
    const signals = read("src/components/customer-signals.tsx");
    assert.match(signals, /<option value="demo">Demo<\/option>/);
    assert.match(signals, /<option value="real">Real<\/option>/);
    assert.match(signals, /value === "demo"/);
    assert.match(signals, /wallet === "real" \? accountId/);
    assert.match(signals, /followSignalTrade/);
    assert.match(signals, /clientFacingTradingAccounts/);
  });
});

describe("Demo finance stays off Real money movement", () => {
  it("rejects Demo deposits and withdrawals on the server", () => {
    assert.throws(() => assertDepositWallet("demo"), (error: Error) => {
      assert.equal(error.message, DEMO_DEPOSIT_BLOCKED);
      return true;
    });
    assert.throws(() => assertDepositWallet("DEMO"), /Real wallet only/);
    assert.doesNotThrow(() => assertDepositWallet("real"));
    assert.doesNotThrow(() => assertDepositWallet(null));
    assert.throws(() => assertWithdrawalSource("demo"), /Real wallet only/);
    assert.throws(() => assertWithdrawalSource("demo_wallet"), /cannot be withdrawn/);
  });

  it("routes Demo signal trades to the Demo book with no Real ledger effect", () => {
    assert.deepEqual(signalTradeEffects("demo"), {
      book: "demo",
      writesLedger: false,
      affectsRealWallet: false,
    });
    assert.deepEqual(signalTradeEffects("real"), {
      book: "real",
      writesLedger: true,
      affectsRealWallet: true,
    });
  });

  it("filters Demo accounts and Demo trades out of Client finance lists", () => {
    assert.deepEqual(
      clientFacingTradingAccounts([
        { kind: "demo", login: "D1" },
        { kind: "real", login: "R1" },
        { kind: "standard", login: "R2" },
      ]).map((row) => row.kind),
      ["real", "standard"],
    );
    assert.deepEqual(
      clientFacingTrades([
        { wallet: "demo", symbol: "EURUSD" },
        { wallet: "real", symbol: "EURUSD" },
      ]).map((row) => row.wallet),
      ["real"],
    );
  });
});

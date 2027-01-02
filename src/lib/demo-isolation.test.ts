import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEMO_ADMIN_BLOCKED,
  DEMO_STARTING_BALANCE,
  assertDepositAutoTransferTarget,
  assertDepositWallet,
  clientCreatableMt5Kind,
  assertLiveMt5Account,
  assertRealAdminWallet,
  assertWithdrawalSource,
  demoMt5Usd,
  liveMt5Usd,
  liveTradingAccounts,
  realAccountTotals,
  realWalletUsd,
  tradeWritesFinancialLedger,
} from "./demo-isolation.ts";
import { availableFunds, totalBalance, totalEquity } from "./dashboard-math.ts";

const demoAccount = { kind: "demo", login: "D100001", clientId: "c1" };
const realAccount = { kind: "real", login: "R100001", clientId: "c1" };
const standardAccount = { kind: "standard", login: "R100002", clientId: "c1" };

describe("Demo finance isolation", () => {
  it("keeps the existing $100,000 system Demo starting balance", () => {
    assert.equal(DEMO_STARTING_BALANCE, 100_000);
  });

  it("rejects Demo as a Wallet to MT5 destination", () => {
    assert.throws(() => assertLiveMt5Account(demoAccount, "Wallet to MT5"), (error: Error) => {
      assert.match(error.message, /Demo accounts are system-funded/);
      assert.match(error.message, /Wallet to MT5/);
      return true;
    });
    assert.doesNotThrow(() => assertLiveMt5Account(realAccount, "Wallet to MT5"));
    assert.doesNotThrow(() => assertLiveMt5Account(standardAccount, "Wallet to MT5"));
  });

  it("rejects Demo as an MT5 to Wallet source", () => {
    assert.throws(() => assertLiveMt5Account(demoAccount, "MT5 to Wallet"), /MT5 to Wallet/);
  });

  it("rejects Demo on either side of an MT5 to MT5 transfer", () => {
    assert.throws(() => assertLiveMt5Account(demoAccount, "MT5 to MT5 source"), /MT5 to MT5 source/);
    assert.throws(() => assertLiveMt5Account(demoAccount, "MT5 to MT5 destination"), /MT5 to MT5 destination/);
    assert.doesNotThrow(() => assertLiveMt5Account(realAccount, "MT5 to MT5 source"));
  });

  it("rejects Demo in client-to-client transfer payloads that name a Demo account", () => {
    assert.throws(() => assertLiveMt5Account(demoAccount, "client-to-client transfer"), /client-to-client/);
  });

  it("rejects Demo auto-transfer after a deposit", () => {
    assert.throws(() => assertDepositAutoTransferTarget(demoAccount, "c1"), /deposit auto-transfer/);
    assert.doesNotThrow(() => assertDepositAutoTransferTarget(realAccount, "c1"));
  });

  it("rejects Demo as a withdrawal source", () => {
    assert.throws(() => assertWithdrawalSource("demo"), /Real wallet only/);
    assert.throws(() => assertWithdrawalSource("demo_mt5"), /cannot be withdrawn/);
    assert.doesNotThrow(() => assertWithdrawalSource("real"));
    assert.doesNotThrow(() => assertWithdrawalSource(null));
  });

  it("rejects Demo as a deposit wallet", () => {
    assert.throws(() => assertDepositWallet("demo"), /Real wallet only/);
    assert.doesNotThrow(() => assertDepositWallet("real"));
  });

  it("rejects Admin credit, debit, set, adjustment, and refund against Demo", () => {
    assert.throws(() => assertRealAdminWallet("demo"), (error: Error) => {
      assert.equal(error.message, DEMO_ADMIN_BLOCKED);
      return true;
    });
    assert.doesNotThrow(() => assertRealAdminWallet("real"));
  });

  it("creates only Real accounts from client input and still treats existing Standard accounts as live", () => {
    assert.equal(clientCreatableMt5Kind("real"), "real");
    assert.equal(clientCreatableMt5Kind(null), "real");
    assert.throws(() => clientCreatableMt5Kind("standard"), /Real accounts/);
    assert.throws(() => clientCreatableMt5Kind("demo"), /Real trading account/);
    assert.doesNotThrow(() => assertLiveMt5Account(standardAccount, "Wallet to MT5"));
  });

  it("hides Demo accounts from live transfer pickers", () => {
    assert.deepEqual(
      liveTradingAccounts([demoAccount, realAccount, standardAccount]).map((row) => row.kind),
      ["real", "standard"],
    );
  });

  it("never writes financial ledger entries for Demo trades", () => {
    assert.equal(tradeWritesFinancialLedger("demo"), false);
    assert.equal(tradeWritesFinancialLedger("real"), true);
  });

  it("counts only Real wallet and Real trading accounts in dashboard totals", () => {
    const wallet = realWalletUsd([
      { currency: "USD", available: 200, locked: 50 },
      { currency: "EUR", available: 0, locked: 0 },
    ]);
    const live = liveMt5Usd([
      { kind: "demo", currency: "USD", balance: 100_000, equity: 100_000 },
      { kind: "real", currency: "USD", balance: 80, equity: 90 },
    ]);
    const demo = demoMt5Usd([
      { kind: "demo", currency: "USD", balance: 100_000, equity: 100_000 },
      { kind: "real", currency: "USD", balance: 80, equity: 90 },
    ]);
    const totals = realAccountTotals({
      realWalletUsd: wallet.total,
      realWalletAvailableUsd: wallet.available,
      realMt5BalanceUsd: live.balance,
      realMt5EquityUsd: live.equity,
      paperRealCash: 20,
      paperRealFreeCash: 15,
      paperRealEquity: 25,
    });
    assert.equal(wallet.total, 250);
    assert.equal(live.balance, 80);
    assert.equal(demo.balance, 100_000);
    assert.equal(totals.totalBalance, 350);
    assert.equal(totals.totalEquity, 365);
    assert.equal(totals.availableFunds, 295);
    assert.ok(totals.totalBalance < 100_000);
  });
});

describe("dashboard math excludes Demo", () => {
  const demo = { kind: "demo" as const, cash: 100_000, freeCash: 99_000 };
  const real = { kind: "real" as const, cash: 250, freeCash: 250 };
  const positions = [
    { wallet: "demo" as const, symbol: "AAPL", name: "Apple", shares: 2, avgPrice: 100 },
    { wallet: "real" as const, symbol: "AAPL", name: "Apple", shares: 1, avgPrice: 100 },
  ];

  it("total balance, equity, and available funds ignore Demo", () => {
    const quotes = { AAPL: { price: 110 } };
    assert.equal(totalBalance(demo, real), 250);
    assert.equal(totalEquity(demo, real, positions, quotes), 360);
    assert.equal(availableFunds(demo, real), 250);
  });
});

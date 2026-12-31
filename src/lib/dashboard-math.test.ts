import assert from "node:assert/strict";
import { test } from "node:test";
import {
  availableFunds,
  landingPathForRole,
  signalVisibleToClient,
  totalBalance,
  totalEquity,
  verificationLabel,
  walletEquity,
} from "./dashboard-math.ts";

const demo = { kind: "demo" as const, cash: 100_000, freeCash: 99_000 };
const real = { kind: "real" as const, cash: 250, freeCash: 250 };
const positions = [
  { wallet: "demo" as const, symbol: "AAPL", name: "Apple", shares: 2, avgPrice: 100 },
  { wallet: "real" as const, symbol: "AAPL", name: "Apple", shares: 1, avgPrice: 100 },
];

test("total balance counts only Real cash", () => {
  assert.equal(totalBalance(demo, real), 250);
});

test("equity matches Real cash plus marked Real positions", () => {
  const quotes = { AAPL: { price: 110 } };
  assert.equal(walletEquity(demo, positions, quotes), 100_220);
  assert.equal(walletEquity(real, positions, quotes), 360);
  assert.equal(totalEquity(demo, real, positions, quotes), 360);
});

test("available funds counts only Real free cash", () => {
  assert.equal(availableFunds(demo, real), 250);
});

test("clients land on the dashboard and staff stay on the desk", () => {
  assert.equal(landingPathForRole("client"), "/dashboard");
  assert.equal(landingPathForRole("admin"), "/desk");
  assert.equal(landingPathForRole("support"), "/desk");
  assert.equal(landingPathForRole("technician"), "/desk");
});

test("admin signals follow the referring admin; desk signals stay visible", () => {
  assert.equal(signalVisibleToClient({ authorId: null, authorRole: null, referredBy: "admin-1" }), true);
  assert.equal(
    signalVisibleToClient({ authorId: "tech-1", authorRole: "technician", referredBy: "admin-1" }),
    true,
  );
  assert.equal(
    signalVisibleToClient({ authorId: "admin-1", authorRole: "admin", referredBy: "admin-1" }),
    true,
  );
  assert.equal(
    signalVisibleToClient({ authorId: "admin-2", authorRole: "admin", referredBy: "admin-1" }),
    false,
  );
});

test("verification badge uses the real account record", () => {
  assert.equal(verificationLabel(true, "active"), "Verified");
  assert.equal(verificationLabel(false, "active"), "Pending verification");
  assert.equal(verificationLabel(true, "restricted"), "Restricted");
});

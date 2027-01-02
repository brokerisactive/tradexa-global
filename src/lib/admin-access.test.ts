import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { adminGateRedirect, asFinanceList, assertDeskManager } from "./admin-access.ts";
import type { Viewer } from "./orders.types.ts";

function viewer(role: Viewer["role"]): Viewer {
  return { userId: "u1", name: "Test", email: "t@example.com", role, clientId: null };
}

describe("assertDeskManager", () => {
  it("allows admin and technician", () => {
    assert.doesNotThrow(() => assertDeskManager(viewer("admin")));
    assert.doesNotThrow(() => assertDeskManager(viewer("technician")));
  });

  it("rejects support and clients", () => {
    assert.throws(() => assertDeskManager(viewer("support")), /TwinkleTechnician/);
    assert.throws(() => assertDeskManager(viewer("client")), /TwinkleTechnician/);
  });
});

describe("admin finance gate", () => {
  it("lets Admin and TwinkleTechnician stay on the finance desk", () => {
    assert.equal(adminGateRedirect("admin"), null);
    assert.equal(adminGateRedirect("technician"), null);
  });

  it("sends a client to the client dashboard instead of the trading desk", () => {
    assert.equal(adminGateRedirect("client"), "/dashboard");
  });

  it("sends an unknown or missing role to sign-in", () => {
    assert.equal(adminGateRedirect(null), "/login");
    assert.equal(adminGateRedirect("support"), "/login");
  });

  it("treats a missing finance list as empty so legacy null payloads cannot crash the desk", () => {
    assert.deepEqual(asFinanceList(null), []);
    assert.deepEqual(asFinanceList(undefined), []);
    assert.deepEqual(asFinanceList([{ id: "d1" }]), [{ id: "d1" }]);
  });

  it("keeps the finance desk gate and loader null-safe", () => {
    const shell = readFileSync(new URL("../../src/components/admin-shell.tsx", import.meta.url), "utf8");
    const finance = readFileSync(new URL("../../src/lib/finance.functions.ts", import.meta.url), "utf8");
    const page = readFileSync(new URL("../../src/components/admin-finance.tsx", import.meta.url), "utf8");
    assert.match(shell, /adminGateRedirect\(viewer\.role\)/);
    assert.match(shell, /userId/);
    assert.equal(shell.includes('Navigate to="/desk"'), false);
    assert.match(finance, /asFinanceList\(await listPendingDeposits/);
    assert.match(finance, /Staff only/);
    assert.match(page, /asFinanceList\(data\.deposits\)/);
  });
});

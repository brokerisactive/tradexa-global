import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assertDeskManager } from "./admin-access.ts";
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

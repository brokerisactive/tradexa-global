import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isDeskManagerRole, roleLabel } from "./role-labels.ts";

describe("roleLabel", () => {
  it("standardizes the three live roles", () => {
    assert.equal(roleLabel("client"), "Customer");
    assert.equal(roleLabel("admin"), "Admin");
    assert.equal(roleLabel("technician"), "TwinkleTechnician");
  });

  it("keeps a readable label for legacy support rows", () => {
    assert.equal(roleLabel("support"), "Support");
  });
});

describe("isDeskManagerRole", () => {
  it("allows Admin and TwinkleTechnician only", () => {
    assert.equal(isDeskManagerRole("admin"), true);
    assert.equal(isDeskManagerRole("technician"), true);
    assert.equal(isDeskManagerRole("support"), false);
    assert.equal(isDeskManagerRole("client"), false);
  });
});

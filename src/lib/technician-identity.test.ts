import assert from "node:assert/strict";
import { test } from "node:test";
import { isTechnicianIdentity, normalizeHandle } from "./technician-identity.ts";

test("normalizeHandle strips spaces and punctuation", () => {
  assert.equal(normalizeHandle("Twinkle Technician"), "twinkletechnician");
  assert.equal(normalizeHandle("twinkle-technician"), "twinkletechnician");
});

test("recognizes username, email, and display name", () => {
  assert.equal(isTechnicianIdentity({ username: "TwinkleTechnician" }), true);
  assert.equal(isTechnicianIdentity({ email: "twinkletechnician@tradexa.example" }), true);
  assert.equal(isTechnicianIdentity({ name: "Twinkle Technician" }), true);
  assert.equal(isTechnicianIdentity({ firstName: "Twinkle", surname: "Technician" }), true);
});

test("does not treat ordinary clients as technician", () => {
  assert.equal(isTechnicianIdentity({ username: "adaokonkwo", email: "ada@example.com", name: "Ada Okonkwo" }), false);
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  assertAlphanumericReferrerCode,
  isAlphanumericReferrerCode,
  normalizeReferrerCode,
  referrerCursorAfterNormalize,
} from "./referrer-code.ts";

describe("referrer code normalization", () => {
  it("uppercases letters and strips spaces and punctuation", () => {
    assert.equal(normalizeReferrerCode(" rs zr-89 "), "RSZR89");
    assert.equal(normalizeReferrerCode("admin01"), "ADMIN01");
    assert.equal(normalizeReferrerCode("RSZR89"), "RSZR89");
  });

  it("accepts letters and numbers only", () => {
    assert.equal(isAlphanumericReferrerCode("RSZR89"), true);
    assert.equal(isAlphanumericReferrerCode("rszr89"), true);
    assert.equal(isAlphanumericReferrerCode("ab"), false);
    assert.equal(isAlphanumericReferrerCode("RS ZR"), true);
    assert.throws(() => assertAlphanumericReferrerCode("x"), /valid referrer code/);
    assert.equal(assertAlphanumericReferrerCode("rszr89"), "RSZR89");
  });

  it("keeps the cursor on the same kept character while typing", () => {
    assert.equal(referrerCursorAfterNormalize("rs zr", 3), 2);
    assert.equal(referrerCursorAfterNormalize("rszr89", 6), 6);
    assert.equal(referrerCursorAfterNormalize("ab-12", 3), 2);
  });
});

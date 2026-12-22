import assert from "node:assert/strict";
import { test } from "node:test";
import {
  adminVerifyCodesMatch,
  adminVerifyIdentifier,
  decodeAdminVerifyRecord,
  encodeAdminVerifyRecord,
  generateAdminVerifyCode,
  hashAdminVerifyCode,
  isAdminVerifyCode,
} from "./admin-verify-code.ts";

test("admin verification codes are six digits", () => {
  const code = generateAdminVerifyCode();
  assert.equal(isAdminVerifyCode(code), true);
  assert.equal(isAdminVerifyCode("12ab56"), false);
  assert.equal(isAdminVerifyCode("12345"), false);
});

test("a code matches only the email it was issued for", () => {
  const hash = hashAdminVerifyCode("admin@example.com", "123456");
  assert.equal(adminVerifyCodesMatch("admin@example.com", "123456", hash), true);
  assert.equal(adminVerifyCodesMatch("other@example.com", "123456", hash), false);
  assert.equal(adminVerifyCodesMatch("admin@example.com", "000000", hash), false);
});

test("verification records round-trip and identifiers stay email-specific", () => {
  const encoded = encodeAdminVerifyRecord({ hash: "abc", attempts: 2 });
  assert.deepEqual(decodeAdminVerifyRecord(encoded), { hash: "abc", attempts: 2 });
  assert.equal(decodeAdminVerifyRecord("not-json"), null);
  assert.equal(adminVerifyIdentifier("Admin@Example.com"), "admin-create:admin@example.com");
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  VERIFY_LINK_TTL_SEC,
  resendWaitMs,
  rewriteVerifyUrl,
  verifyErrorMessage,
} from "./email-verify-link.ts";

describe("client email verification links", () => {
  it("keeps verification tokens valid for 24 hours", () => {
    assert.equal(VERIFY_LINK_TTL_SEC, 86400);
  });

  it("rate-limits resend for 60 seconds", () => {
    const now = new Date("2026-12-31T12:00:30.000Z");
    assert.equal(resendWaitMs("2026-12-31T12:00:00.000Z", now), 30_000);
    assert.equal(resendWaitMs("2026-12-31T11:59:00.000Z", now), 0);
  });

  it("rewrites verification links onto BETTER_AUTH_URL", () => {
    assert.equal(
      rewriteVerifyUrl(
        "http://localhost:8080/api/auth/verify-email?token=abc&callbackURL=%2Fverify-email",
        "https://tradexaglobalfx.com",
      ),
      "https://tradexaglobalfx.com/api/auth/verify-email?token=abc&callbackURL=%2Fverify-email",
    );
  });

  it("explains expired and used links", () => {
    assert.match(verifyErrorMessage("TOKEN_EXPIRED"), /expired/);
    assert.match(verifyErrorMessage("TOKEN_USED"), /already been used/);
  });
});

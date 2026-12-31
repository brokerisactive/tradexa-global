import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";

function read(path: string) {
  return readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");
}

describe("client registration verification", () => {
  it("validates the referrer code before showing reCAPTCHA", () => {
    const card = read("src/components/login-card.tsx");
    const continueFn = card.slice(card.indexOf("async function continueAfterReferrer"), card.indexOf("async function createAccountAfterCaptcha"));
    assert.match(continueFn, /checkReferrerCode/);
    assert.equal(/getCaptchaToken/.test(continueFn), false);
    assert.equal(/verifyRecaptcha/.test(continueFn), false);
    assert.match(card, /setReferrerError/);
    assert.match(card, /Please enter a valid referrer code\./);
    assert.match(card, /referrerRef\.current\?\.focus/);
    assert.match(card, /An email verification link to complete your sign up has been sent to your email/);
    assert.match(card, /step === 2/);
    assert.match(card, /PhoneCountryCodeInput/);
    assert.match(card, /applyCountrySelection/);
    assert.match(card, /applyDialInput/);
    assert.match(card, /referrerExampleHint/);
    assert.match(card, /getReferrerCodeExample/);
    assert.match(card, /Enter a valid country code|INVALID_COUNTRY_CODE_MESSAGE/);
  });

  it("uses a 24-hour Better Auth verification link and keeps Admin codes separate", () => {
    const server = read("src/lib/auth/server.ts");
    const admin = read("src/components/admin-manage-admins.tsx");
    assert.match(server, /expiresIn: 60 \* 60 \* 24/);
    assert.match(server, /autoSignInAfterVerification: true/);
    assert.match(admin, /6-digit verification code/);
  });
});

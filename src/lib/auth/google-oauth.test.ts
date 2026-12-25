import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isGoogleOAuthConfigured } from "./google-oauth.ts";
import {
  decodeOauthSignupDraft,
  encodeOauthSignupDraft,
  splitDisplayName,
} from "./oauth-signup.ts";

describe("direct Google OAuth configuration", () => {
  it("is enabled only when both client id and secret are present", () => {
    assert.equal(isGoogleOAuthConfigured("id.apps.googleusercontent.com", "secret"), true);
    assert.equal(isGoogleOAuthConfigured("id.apps.googleusercontent.com", ""), false);
    assert.equal(isGoogleOAuthConfigured("", "secret"), false);
    assert.equal(isGoogleOAuthConfigured(undefined, undefined), false);
    assert.equal(isGoogleOAuthConfigured("  ", "secret"), false);
  });
});

describe("OAuth signup draft cookie", () => {
  it("round-trips a referrer code and profile fields", () => {
    const encoded = encodeOauthSignupDraft({
      referrerCode: " ab12 ",
      firstName: "Ada",
      surname: "Lovelace",
      country: "Nigeria",
      phoneCountryCode: "234",
      phone: "8012345678",
    });
    assert.ok(encoded);
    assert.deepEqual(decodeOauthSignupDraft(encoded), {
      referrerCode: "AB12",
      firstName: "Ada",
      surname: "Lovelace",
      country: "Nigeria",
      phoneCountryCode: "234",
      phone: "8012345678",
    });
  });

  it("returns an empty draft for missing or invalid cookies", () => {
    assert.equal(encodeOauthSignupDraft({}), null);
    assert.deepEqual(decodeOauthSignupDraft(null), {});
    assert.deepEqual(decodeOauthSignupDraft("not-json"), {});
  });

  it("splits a Google display name", () => {
    assert.deepEqual(splitDisplayName("Ada Lovelace"), { firstName: "Ada", surname: "Lovelace" });
    assert.deepEqual(splitDisplayName("Prince"), { firstName: "Prince", surname: "" });
  });
});

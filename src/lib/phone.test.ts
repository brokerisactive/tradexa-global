import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { COUNTRIES } from "./countries.ts";
import {
  dialCodeFieldError,
  formatDialCode,
  INVALID_COUNTRY_CODE_MESSAGE,
  isKnownDialCode,
  localPhoneFromStored,
  MAX_DIAL_CODE_DIGITS,
  maybeNormalizeSignupPhone,
  normalizeSignupPhone,
  sanitizeDialCodeInput,
  sanitizeLocalPhoneInput,
} from "./phone.ts";

describe("phone country code sanitizing", () => {
  it("keeps a leading plus out of the stored digits and drops letters, spaces, and symbols", () => {
    assert.equal(sanitizeDialCodeInput("+234"), "234");
    assert.equal(sanitizeDialCodeInput(" +44 "), "44");
    assert.equal(sanitizeDialCodeInput("2a3b4"), "234");
    assert.equal(sanitizeDialCodeInput("+2 3-4"), "234");
    assert.equal(sanitizeDialCodeInput("abc"), "");
    assert.equal(formatDialCode("234"), "+234");
    assert.equal(formatDialCode(""), "+");
  });

  it("limits length to a valid country dial code and blocks extra digits", () => {
    assert.equal(MAX_DIAL_CODE_DIGITS, 4);
    assert.equal(sanitizeDialCodeInput("1"), "1");
    assert.equal(sanitizeDialCodeInput("12"), "1");
    assert.equal(sanitizeDialCodeInput("+1 415 555 0100"), "1");
    assert.equal(sanitizeDialCodeInput("44"), "44");
    assert.equal(sanitizeDialCodeInput("4499"), "44");
    assert.equal(sanitizeDialCodeInput("234"), "234");
    assert.equal(sanitizeDialCodeInput("2345"), "234");
    assert.equal(sanitizeDialCodeInput("2348012345678"), "234");
    assert.equal(sanitizeDialCodeInput("99999"), "9999");
    assert.ok(COUNTRIES.every((country) => country.dial.length >= 1 && country.dial.length <= MAX_DIAL_CODE_DIGITS));
  });

  it("lets a shared prefix grow until the code is complete", () => {
    assert.equal(sanitizeDialCodeInput("2"), "2");
    assert.equal(sanitizeDialCodeInput("23"), "23");
    assert.equal(sanitizeDialCodeInput("234"), "234");
    assert.equal(isKnownDialCode("234"), true);
    assert.equal(isKnownDialCode("23"), false);
    assert.equal(dialCodeFieldError("23"), null);
    assert.equal(dialCodeFieldError("999"), INVALID_COUNTRY_CODE_MESSAGE);
    assert.equal(dialCodeFieldError("234"), null);
  });
});

describe("phone number stays separate from the country code", () => {
  it("strips a stored or pasted international prefix from the national number", () => {
    assert.equal(localPhoneFromStored("+2348012345678", "234"), "8012345678");
    assert.equal(localPhoneFromStored("2348012345678", "234"), "8012345678");
    assert.equal(sanitizeLocalPhoneInput("+234 801 234 5678", "234"), "8012345678");
    assert.equal(sanitizeLocalPhoneInput("08012345678", "234"), "08012345678");
    assert.equal(sanitizeLocalPhoneInput("8012345678", "234"), "8012345678");
  });

  it("stores +<code><number> and rejects an unknown country code", () => {
    assert.deepEqual(normalizeSignupPhone("+234", "08012345678"), {
      phoneCountryCode: "234",
      phone: "+23408012345678",
    });
    assert.deepEqual(normalizeSignupPhone("234", "+2348012345678"), {
      phoneCountryCode: "234",
      phone: "+2348012345678",
    });
    assert.throws(() => normalizeSignupPhone("999", "8012345678"), /valid country code/);
    assert.throws(() => normalizeSignupPhone("23", "8012345678"), /valid country code/);
    assert.throws(() => normalizeSignupPhone("2345", "8012345678"), /valid country code/);
    assert.equal(maybeNormalizeSignupPhone("", ""), null);
    assert.throws(() => maybeNormalizeSignupPhone("12", "4155550100"), /valid country code/);
  });
});

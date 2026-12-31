import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyCountrySelection, applyDialInput, dialFromCountry } from "./country-phone.ts";
import { countryForDialCode } from "./countries.ts";
import { localCurrencyFor } from "./currency.ts";

describe("two-way country and phone country code autofill", () => {
  it("fills the dial code from the selected country", () => {
    assert.deepEqual(applyCountrySelection("Nigeria"), {
      country: "Nigeria",
      dial: "234",
      currency: "NGN",
    });
    assert.equal(dialFromCountry("Canada"), "1");
    assert.equal(applyCountrySelection("United Kingdom").dial, "44");
    assert.equal(applyCountrySelection("United Kingdom").currency, "GBP");
  });

  it("selects the matching country once a typed code is complete", () => {
    const nigeria = applyDialInput("234", "United States");
    assert.equal(nigeria.country, "Nigeria");
    assert.equal(nigeria.dial, "234");
    assert.equal(nigeria.currency, "NGN");
    assert.equal(nigeria.changedCountry, true);

    const incomplete = applyDialInput("23", "Nigeria");
    assert.equal(incomplete.country, "Nigeria");
    assert.equal(incomplete.changedCountry, false);
    assert.equal(countryForDialCode("23", "Nigeria"), undefined);
  });

  it("keeps a shared-code country and otherwise picks the common default", () => {
    assert.equal(applyDialInput("1", "Canada").country, "Canada");
    assert.equal(applyDialInput("1", "Canada").currency, "CAD");
    assert.equal(applyDialInput("1", "Jamaica").country, "Jamaica");
    assert.equal(applyDialInput("1", "Nigeria").country, "United States");
    assert.equal(applyDialInput("1", "Nigeria").currency, "USD");

    assert.equal(applyDialInput("7", "Kazakhstan").country, "Kazakhstan");
    assert.equal(applyDialInput("7", "Kazakhstan").currency, "KZT");
    assert.equal(applyDialInput("7", "Nigeria").country, "Russia");
    assert.equal(applyDialInput("7", "Nigeria").currency, "RUB");

    assert.equal(applyDialInput("44", "United Kingdom").country, "United Kingdom");
    assert.equal(applyDialInput("44", "Nigeria").country, "United Kingdom");
    assert.equal(applyDialInput("44", "Nigeria").currency, "GBP");
  });

  it("does not bounce country and dial back and forth", () => {
    const fromCountry = applyCountrySelection("Canada");
    const fromDial = applyDialInput(fromCountry.dial, fromCountry.country);
    assert.equal(fromDial.country, "Canada");
    assert.equal(fromDial.dial, "1");
    assert.equal(fromDial.changedCountry, false);

    const typed = applyDialInput("234", "Canada");
    const again = applyCountrySelection(typed.country);
    assert.equal(again.country, "Nigeria");
    assert.equal(again.dial, typed.dial);
    assert.equal(localCurrencyFor(typed.country, typed.dial), "NGN");
  });
});

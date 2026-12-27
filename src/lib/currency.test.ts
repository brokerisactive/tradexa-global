import assert from "node:assert/strict";
import { test } from "node:test";
import { COUNTRIES, COUNTRY_OPTIONS, findCountry, uniqueCountryCurrencies } from "./countries.ts";
import { formatMoney, localCurrencyFor, walletCurrencies } from "./currency.ts";
import { FALLBACK_USD, fallbackFxRate } from "./fx-fallback.ts";
import { currencyAmountParts, formatWalletAmount } from "./wallet-amount.ts";

test("world country list is complete, unique, and alphabetically sorted", () => {
  assert.ok(COUNTRIES.length >= 195, `expected at least 195 countries, got ${COUNTRIES.length}`);
  assert.equal(COUNTRY_OPTIONS.length, COUNTRIES.length);

  const names = COUNTRIES.map((country) => country.name);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b)));

  const iso = new Set(COUNTRIES.map((country) => country.iso2));
  assert.equal(iso.size, COUNTRIES.length);

  for (const country of COUNTRIES) {
    assert.match(country.iso2, /^[A-Z]{2}$/);
    assert.match(country.dial, /^\d{1,4}$/);
    assert.match(country.currency, /^[A-Z]{3}$/);
    assert.equal(findCountry(country.name)?.iso2, country.iso2);
    assert.equal(findCountry(country.iso2)?.currency, country.currency);
    assert.equal(localCurrencyFor(country.name, country.dial), country.currency);
    assert.equal(localCurrencyFor(country.iso2, null), country.currency);
  }
});

test("aliases resolve to the official country and local wallet currency", () => {
  assert.equal(findCountry("USA")?.name, "United States");
  assert.equal(findCountry("US")?.currency, "USD");
  assert.equal(findCountry("UK")?.name, "United Kingdom");
  assert.equal(findCountry("GB")?.currency, "GBP");
  assert.equal(findCountry("UAE")?.currency, "AED");
  assert.equal(localCurrencyFor("USA", "1"), "USD");
  assert.equal(localCurrencyFor("UK", "44"), "GBP");
});

test("selected country wins over shared dial codes", () => {
  assert.equal(localCurrencyFor("Canada", "1"), "CAD");
  assert.equal(localCurrencyFor("Canada", "1", "14165550100"), "CAD");
  assert.equal(localCurrencyFor("United States", "1"), "USD");
  assert.equal(localCurrencyFor("Jamaica", "1"), "JMD");
  assert.equal(localCurrencyFor("Kazakhstan", "7"), "KZT");
  assert.equal(localCurrencyFor("Russia", "7"), "RUB");
  assert.equal(localCurrencyFor(null, "1"), "USD");
  assert.equal(localCurrencyFor(null, "44"), "GBP");
});

test("local wallets open the right currency bucket for representative countries", () => {
  assert.equal(localCurrencyFor("Nigeria", "234"), "NGN");
  assert.equal(localCurrencyFor("Egypt", "20"), "EGP");
  assert.equal(localCurrencyFor("Philippines", "63"), "PHP");
  assert.equal(localCurrencyFor("Switzerland", "41"), "CHF");
  assert.deepEqual(walletCurrencies("NGN"), ["USD", "EUR", "GBP", "NGN"]);
  assert.deepEqual(walletCurrencies("EGP"), ["USD", "EUR", "GBP", "EGP"]);
  assert.deepEqual(walletCurrencies("PHP"), ["USD", "EUR", "GBP", "PHP"]);
  assert.deepEqual(walletCurrencies("CHF"), ["USD", "EUR", "GBP", "CHF"]);
  assert.deepEqual(walletCurrencies("CAD"), ["USD", "EUR", "GBP", "CAD"]);
  assert.deepEqual(walletCurrencies("USD"), ["USD", "EUR", "GBP"]);
  assert.deepEqual(walletCurrencies("EUR"), ["USD", "EUR", "GBP"]);
  assert.deepEqual(walletCurrencies("GBP"), ["USD", "EUR", "GBP"]);
});

test("every local currency formats and has a fallback FX rate", () => {
  for (const currency of uniqueCountryCurrencies()) {
    assert.equal(typeof FALLBACK_USD[currency], "number");
    assert.ok(FALLBACK_USD[currency] > 0);
    assert.doesNotThrow(() => formatMoney(12.5, currency));
    assert.doesNotThrow(() => formatWalletAmount(12.5, currency));
    assert.ok(currencyAmountParts(12.5, currency).length > 0);
    const toUsd = fallbackFxRate(currency, "USD");
    const fromUsd = fallbackFxRate("USD", currency);
    assert.ok(Number.isFinite(toUsd) && toUsd > 0);
    assert.ok(Number.isFinite(fromUsd) && fromUsd > 0);
  }
  assert.equal(fallbackFxRate("XYZ", "USD"), 1);
  assert.doesNotThrow(() => formatMoney(10, "XYZ"));
  assert.doesNotThrow(() => formatWalletAmount(10, "XYZ"));
});

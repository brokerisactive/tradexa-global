import { countryForDialCode, findCountry } from "./countries.ts";
import { localCurrencyFor } from "./currency.ts";
import { sanitizeDialCodeInput } from "./phone.ts";

export function dialFromCountry(country: string | null | undefined) {
  return findCountry(country)?.dial ?? "";
}

export function applyCountrySelection(countryName: string) {
  const match = findCountry(countryName);
  return {
    country: match?.name ?? countryName,
    dial: match?.dial ?? "",
    currency: localCurrencyFor(match?.name ?? countryName, match?.dial),
  };
}

/**
 * Apply a typed phone country code. Incomplete prefixes leave the country
 * unchanged. Complete codes update the country (and therefore local currency)
 * without bouncing back into the dial field.
 */
export function applyDialInput(digits: string, currentCountry: string) {
  const dial = sanitizeDialCodeInput(digits);
  const match = countryForDialCode(dial, currentCountry);
  const country = match?.name ?? currentCountry;
  return {
    dial,
    country,
    currency: localCurrencyFor(country, dial),
    changedCountry: Boolean(match && match.name !== currentCountry),
  };
}

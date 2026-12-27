import {
  COUNTRY_OPTIONS,
  currencyForDial,
  findCountry,
  matchDialCode,
} from "./countries.ts";

export { COUNTRY_OPTIONS };
export type { CountryRecord } from "./countries.ts";
export { COUNTRIES, findCountry } from "./countries.ts";

export const BASE_CURRENCIES = ["USD", "EUR", "GBP"] as const;

export type FiatCurrency = string;

export function normalizeCountry(value: string | null | undefined) {
  return (value ?? "").trim().toLowerCase();
}

export function digits(value: string | null | undefined) {
  return (value ?? "").replace(/\D+/g, "");
}

export function localCurrencyFor(country?: string | null, phoneCountryCode?: string | null, phone?: string | null) {
  const fromCountry = findCountry(country);
  if (fromCountry) return fromCountry.currency;

  const dial = matchDialCode(phoneCountryCode) || matchDialCode(phone);
  const fromDial = dial ? currencyForDial(dial) : undefined;
  if (fromDial) return fromDial;
  return "USD";
}

export function walletCurrencies(localCurrency: string) {
  const local = localCurrency.toUpperCase();
  const list: string[] = [...BASE_CURRENCIES];
  if (!list.includes(local)) list.push(local);
  return list;
}

export function formatMoney(amount: number, currency: string) {
  const code = (currency || "USD").toUpperCase();
  try {
    return amount.toLocaleString("en-US", { style: "currency", currency: code, minimumFractionDigits: 2, maximumFractionDigits: 2 });
  } catch {
    return `${code} ${amount.toFixed(2)}`;
  }
}

export const BASE_CURRENCIES = ["USD", "EUR", "GBP"] as const;

export type FiatCurrency = string;

const COUNTRY_CURRENCY: Record<string, string> = {
  nigeria: "NGN",
  ng: "NGN",
  kenya: "KES",
  ke: "KES",
  "south africa": "ZAR",
  za: "ZAR",
  india: "INR",
  in: "INR",
  ghana: "GHS",
  gh: "GHS",
  "united states": "USD",
  usa: "USD",
  us: "USD",
  "united kingdom": "GBP",
  uk: "GBP",
  gb: "GBP",
  germany: "EUR",
  france: "EUR",
  spain: "EUR",
  italy: "EUR",
  netherlands: "EUR",
  ireland: "EUR",
  portugal: "EUR",
  canada: "CAD",
  ca: "CAD",
  australia: "AUD",
  au: "AUD",
  japan: "JPY",
  jp: "JPY",
  uae: "AED",
  "united arab emirates": "AED",
  "saudi arabia": "SAR",
  brazil: "BRL",
  mexico: "MXN",
};

const DIAL_CURRENCY: Record<string, string> = {
  "234": "NGN",
  "254": "KES",
  "27": "ZAR",
  "91": "INR",
  "233": "GHS",
  "1": "USD",
  "44": "GBP",
  "49": "EUR",
  "33": "EUR",
  "34": "EUR",
  "39": "EUR",
  "31": "EUR",
  "353": "EUR",
  "351": "EUR",
  "61": "AUD",
  "81": "JPY",
  "971": "AED",
  "966": "SAR",
  "55": "BRL",
  "52": "MXN",
};

export const COUNTRY_OPTIONS = [
  { country: "Nigeria", dial: "234", currency: "NGN" },
  { country: "Kenya", dial: "254", currency: "KES" },
  { country: "South Africa", dial: "27", currency: "ZAR" },
  { country: "India", dial: "91", currency: "INR" },
  { country: "Ghana", dial: "233", currency: "GHS" },
  { country: "United States", dial: "1", currency: "USD" },
  { country: "United Kingdom", dial: "44", currency: "GBP" },
  { country: "Germany", dial: "49", currency: "EUR" },
  { country: "France", dial: "33", currency: "EUR" },
  { country: "Canada", dial: "1", currency: "CAD" },
  { country: "Australia", dial: "61", currency: "AUD" },
  { country: "United Arab Emirates", dial: "971", currency: "AED" },
  { country: "Japan", dial: "81", currency: "JPY" },
  { country: "Brazil", dial: "55", currency: "BRL" },
] as const;

export function normalizeCountry(value: string | null | undefined) {
  return (value ?? "").trim().toLowerCase();
}

export function digits(value: string | null | undefined) {
  return (value ?? "").replace(/\D+/g, "");
}

export function localCurrencyFor(country?: string | null, phoneCountryCode?: string | null, phone?: string | null) {
  const fromCountry = COUNTRY_CURRENCY[normalizeCountry(country)];
  if (fromCountry) return fromCountry;
  const dial = digits(phoneCountryCode) || digits(phone).slice(0, 3);
  if (DIAL_CURRENCY[dial]) return DIAL_CURRENCY[dial];
  const two = dial.slice(0, 2);
  if (DIAL_CURRENCY[two]) return DIAL_CURRENCY[two];
  return "USD";
}

export function walletCurrencies(localCurrency: string) {
  const local = localCurrency.toUpperCase();
  const list: string[] = [...BASE_CURRENCIES];
  if (!list.includes(local)) list.push(local);
  return list;
}

export function formatMoney(amount: number, currency: string) {
  try {
    return amount.toLocaleString("en-US", { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 });
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

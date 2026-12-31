export type CountryRecord = {
  name: string;
  iso2: string;
  dial: string;
  currency: string;
  aliases?: readonly string[];
};

/** Sovereign states used at registration: 193 UN members plus Vatican City and Palestine. */
export const COUNTRIES: readonly CountryRecord[] = [
  { name: "Afghanistan", iso2: "AF", dial: "93", currency: "AFN" },
  { name: "Albania", iso2: "AL", dial: "355", currency: "ALL" },
  { name: "Algeria", iso2: "DZ", dial: "213", currency: "DZD" },
  { name: "Andorra", iso2: "AD", dial: "376", currency: "EUR" },
  { name: "Angola", iso2: "AO", dial: "244", currency: "AOA" },
  { name: "Antigua and Barbuda", iso2: "AG", dial: "1", currency: "XCD", aliases: ["antigua"] },
  { name: "Argentina", iso2: "AR", dial: "54", currency: "ARS" },
  { name: "Armenia", iso2: "AM", dial: "374", currency: "AMD" },
  { name: "Australia", iso2: "AU", dial: "61", currency: "AUD" },
  { name: "Austria", iso2: "AT", dial: "43", currency: "EUR" },
  { name: "Azerbaijan", iso2: "AZ", dial: "994", currency: "AZN" },
  { name: "Bahamas", iso2: "BS", dial: "1", currency: "BSD", aliases: ["the bahamas"] },
  { name: "Bahrain", iso2: "BH", dial: "973", currency: "BHD" },
  { name: "Bangladesh", iso2: "BD", dial: "880", currency: "BDT" },
  { name: "Barbados", iso2: "BB", dial: "1", currency: "BBD" },
  { name: "Belarus", iso2: "BY", dial: "375", currency: "BYN" },
  { name: "Belgium", iso2: "BE", dial: "32", currency: "EUR" },
  { name: "Belize", iso2: "BZ", dial: "501", currency: "BZD" },
  { name: "Benin", iso2: "BJ", dial: "229", currency: "XOF" },
  { name: "Bhutan", iso2: "BT", dial: "975", currency: "BTN" },
  { name: "Bolivia", iso2: "BO", dial: "591", currency: "BOB", aliases: ["bolivia plurinational state of"] },
  { name: "Bosnia and Herzegovina", iso2: "BA", dial: "387", currency: "BAM", aliases: ["bosnia"] },
  { name: "Botswana", iso2: "BW", dial: "267", currency: "BWP" },
  { name: "Brazil", iso2: "BR", dial: "55", currency: "BRL" },
  { name: "Brunei", iso2: "BN", dial: "673", currency: "BND", aliases: ["brunei darussalam"] },
  { name: "Bulgaria", iso2: "BG", dial: "359", currency: "EUR" },
  { name: "Burkina Faso", iso2: "BF", dial: "226", currency: "XOF" },
  { name: "Burundi", iso2: "BI", dial: "257", currency: "BIF" },
  { name: "Cabo Verde", iso2: "CV", dial: "238", currency: "CVE", aliases: ["cape verde"] },
  { name: "Cambodia", iso2: "KH", dial: "855", currency: "KHR" },
  { name: "Cameroon", iso2: "CM", dial: "237", currency: "XAF" },
  { name: "Canada", iso2: "CA", dial: "1", currency: "CAD" },
  { name: "Central African Republic", iso2: "CF", dial: "236", currency: "XAF" },
  { name: "Chad", iso2: "TD", dial: "235", currency: "XAF" },
  { name: "Chile", iso2: "CL", dial: "56", currency: "CLP" },
  { name: "China", iso2: "CN", dial: "86", currency: "CNY", aliases: ["prc", "people's republic of china"] },
  { name: "Colombia", iso2: "CO", dial: "57", currency: "COP" },
  { name: "Comoros", iso2: "KM", dial: "269", currency: "KMF" },
  { name: "Congo", iso2: "CG", dial: "242", currency: "XAF", aliases: ["republic of the congo", "congo-brazzaville", "congo brazzaville"] },
  { name: "Costa Rica", iso2: "CR", dial: "506", currency: "CRC" },
  { name: "Croatia", iso2: "HR", dial: "385", currency: "EUR" },
  { name: "Cuba", iso2: "CU", dial: "53", currency: "CUP" },
  { name: "Cyprus", iso2: "CY", dial: "357", currency: "EUR" },
  { name: "Czech Republic", iso2: "CZ", dial: "420", currency: "CZK", aliases: ["czechia"] },
  { name: "Democratic Republic of the Congo", iso2: "CD", dial: "243", currency: "CDF", aliases: ["drc", "dr congo", "congo-kinshasa", "congo kinshasa", "zaire"] },
  { name: "Denmark", iso2: "DK", dial: "45", currency: "DKK" },
  { name: "Djibouti", iso2: "DJ", dial: "253", currency: "DJF" },
  { name: "Dominica", iso2: "DM", dial: "1", currency: "XCD" },
  { name: "Dominican Republic", iso2: "DO", dial: "1", currency: "DOP" },
  { name: "Ecuador", iso2: "EC", dial: "593", currency: "USD" },
  { name: "Egypt", iso2: "EG", dial: "20", currency: "EGP" },
  { name: "El Salvador", iso2: "SV", dial: "503", currency: "USD" },
  { name: "Equatorial Guinea", iso2: "GQ", dial: "240", currency: "XAF" },
  { name: "Eritrea", iso2: "ER", dial: "291", currency: "ERN" },
  { name: "Estonia", iso2: "EE", dial: "372", currency: "EUR" },
  { name: "Eswatini", iso2: "SZ", dial: "268", currency: "SZL", aliases: ["swaziland"] },
  { name: "Ethiopia", iso2: "ET", dial: "251", currency: "ETB" },
  { name: "Fiji", iso2: "FJ", dial: "679", currency: "FJD" },
  { name: "Finland", iso2: "FI", dial: "358", currency: "EUR" },
  { name: "France", iso2: "FR", dial: "33", currency: "EUR" },
  { name: "Gabon", iso2: "GA", dial: "241", currency: "XAF" },
  { name: "Gambia", iso2: "GM", dial: "220", currency: "GMD", aliases: ["the gambia"] },
  { name: "Georgia", iso2: "GE", dial: "995", currency: "GEL" },
  { name: "Germany", iso2: "DE", dial: "49", currency: "EUR" },
  { name: "Ghana", iso2: "GH", dial: "233", currency: "GHS" },
  { name: "Greece", iso2: "GR", dial: "30", currency: "EUR" },
  { name: "Grenada", iso2: "GD", dial: "1", currency: "XCD" },
  { name: "Guatemala", iso2: "GT", dial: "502", currency: "GTQ" },
  { name: "Guinea", iso2: "GN", dial: "224", currency: "GNF", aliases: ["guinea-conakry", "guinea conakry"] },
  { name: "Guinea-Bissau", iso2: "GW", dial: "245", currency: "XOF" },
  { name: "Guyana", iso2: "GY", dial: "592", currency: "GYD" },
  { name: "Haiti", iso2: "HT", dial: "509", currency: "HTG" },
  { name: "Honduras", iso2: "HN", dial: "504", currency: "HNL" },
  { name: "Hungary", iso2: "HU", dial: "36", currency: "HUF" },
  { name: "Iceland", iso2: "IS", dial: "354", currency: "ISK" },
  { name: "India", iso2: "IN", dial: "91", currency: "INR" },
  { name: "Indonesia", iso2: "ID", dial: "62", currency: "IDR" },
  { name: "Iran", iso2: "IR", dial: "98", currency: "IRR", aliases: ["iran islamic republic of"] },
  { name: "Iraq", iso2: "IQ", dial: "964", currency: "IQD" },
  { name: "Ireland", iso2: "IE", dial: "353", currency: "EUR" },
  { name: "Israel", iso2: "IL", dial: "972", currency: "ILS" },
  { name: "Italy", iso2: "IT", dial: "39", currency: "EUR" },
  { name: "Ivory Coast", iso2: "CI", dial: "225", currency: "XOF", aliases: ["cote d'ivoire", "côte d'ivoire", "cote divoire"] },
  { name: "Jamaica", iso2: "JM", dial: "1", currency: "JMD" },
  { name: "Japan", iso2: "JP", dial: "81", currency: "JPY" },
  { name: "Jordan", iso2: "JO", dial: "962", currency: "JOD" },
  { name: "Kazakhstan", iso2: "KZ", dial: "7", currency: "KZT" },
  { name: "Kenya", iso2: "KE", dial: "254", currency: "KES" },
  { name: "Kiribati", iso2: "KI", dial: "686", currency: "AUD" },
  { name: "Kuwait", iso2: "KW", dial: "965", currency: "KWD" },
  { name: "Kyrgyzstan", iso2: "KG", dial: "996", currency: "KGS" },
  { name: "Laos", iso2: "LA", dial: "856", currency: "LAK", aliases: ["lao", "lao pdr", "lao people's democratic republic"] },
  { name: "Latvia", iso2: "LV", dial: "371", currency: "EUR" },
  { name: "Lebanon", iso2: "LB", dial: "961", currency: "LBP" },
  { name: "Lesotho", iso2: "LS", dial: "266", currency: "LSL" },
  { name: "Liberia", iso2: "LR", dial: "231", currency: "LRD" },
  { name: "Libya", iso2: "LY", dial: "218", currency: "LYD" },
  { name: "Liechtenstein", iso2: "LI", dial: "423", currency: "CHF" },
  { name: "Lithuania", iso2: "LT", dial: "370", currency: "EUR" },
  { name: "Luxembourg", iso2: "LU", dial: "352", currency: "EUR" },
  { name: "Madagascar", iso2: "MG", dial: "261", currency: "MGA" },
  { name: "Malawi", iso2: "MW", dial: "265", currency: "MWK" },
  { name: "Malaysia", iso2: "MY", dial: "60", currency: "MYR" },
  { name: "Maldives", iso2: "MV", dial: "960", currency: "MVR" },
  { name: "Mali", iso2: "ML", dial: "223", currency: "XOF" },
  { name: "Malta", iso2: "MT", dial: "356", currency: "EUR" },
  { name: "Marshall Islands", iso2: "MH", dial: "692", currency: "USD" },
  { name: "Mauritania", iso2: "MR", dial: "222", currency: "MRU" },
  { name: "Mauritius", iso2: "MU", dial: "230", currency: "MUR" },
  { name: "Mexico", iso2: "MX", dial: "52", currency: "MXN" },
  { name: "Micronesia", iso2: "FM", dial: "691", currency: "USD", aliases: ["federated states of micronesia"] },
  { name: "Moldova", iso2: "MD", dial: "373", currency: "MDL", aliases: ["republic of moldova"] },
  { name: "Monaco", iso2: "MC", dial: "377", currency: "EUR" },
  { name: "Mongolia", iso2: "MN", dial: "976", currency: "MNT" },
  { name: "Montenegro", iso2: "ME", dial: "382", currency: "EUR" },
  { name: "Morocco", iso2: "MA", dial: "212", currency: "MAD" },
  { name: "Mozambique", iso2: "MZ", dial: "258", currency: "MZN" },
  { name: "Myanmar", iso2: "MM", dial: "95", currency: "MMK", aliases: ["burma"] },
  { name: "Namibia", iso2: "NA", dial: "264", currency: "NAD" },
  { name: "Nauru", iso2: "NR", dial: "674", currency: "AUD" },
  { name: "Nepal", iso2: "NP", dial: "977", currency: "NPR" },
  { name: "Netherlands", iso2: "NL", dial: "31", currency: "EUR", aliases: ["holland", "the netherlands"] },
  { name: "New Zealand", iso2: "NZ", dial: "64", currency: "NZD" },
  { name: "Nicaragua", iso2: "NI", dial: "505", currency: "NIO" },
  { name: "Niger", iso2: "NE", dial: "227", currency: "XOF" },
  { name: "Nigeria", iso2: "NG", dial: "234", currency: "NGN" },
  { name: "North Korea", iso2: "KP", dial: "850", currency: "KPW", aliases: ["dprk", "korea dpr"] },
  { name: "North Macedonia", iso2: "MK", dial: "389", currency: "MKD", aliases: ["macedonia"] },
  { name: "Norway", iso2: "NO", dial: "47", currency: "NOK" },
  { name: "Oman", iso2: "OM", dial: "968", currency: "OMR" },
  { name: "Pakistan", iso2: "PK", dial: "92", currency: "PKR" },
  { name: "Palau", iso2: "PW", dial: "680", currency: "USD" },
  { name: "Palestine", iso2: "PS", dial: "970", currency: "ILS", aliases: ["state of palestine"] },
  { name: "Panama", iso2: "PA", dial: "507", currency: "PAB" },
  { name: "Papua New Guinea", iso2: "PG", dial: "675", currency: "PGK" },
  { name: "Paraguay", iso2: "PY", dial: "595", currency: "PYG" },
  { name: "Peru", iso2: "PE", dial: "51", currency: "PEN" },
  { name: "Philippines", iso2: "PH", dial: "63", currency: "PHP" },
  { name: "Poland", iso2: "PL", dial: "48", currency: "PLN" },
  { name: "Portugal", iso2: "PT", dial: "351", currency: "EUR" },
  { name: "Qatar", iso2: "QA", dial: "974", currency: "QAR" },
  { name: "Romania", iso2: "RO", dial: "40", currency: "RON" },
  { name: "Russia", iso2: "RU", dial: "7", currency: "RUB", aliases: ["russian federation"] },
  { name: "Rwanda", iso2: "RW", dial: "250", currency: "RWF" },
  { name: "Saint Kitts and Nevis", iso2: "KN", dial: "1", currency: "XCD", aliases: ["st kitts", "st. kitts", "saint kitts"] },
  { name: "Saint Lucia", iso2: "LC", dial: "1", currency: "XCD", aliases: ["st lucia", "st. lucia"] },
  { name: "Saint Vincent and the Grenadines", iso2: "VC", dial: "1", currency: "XCD", aliases: ["st vincent", "st. vincent"] },
  { name: "Samoa", iso2: "WS", dial: "685", currency: "WST" },
  { name: "San Marino", iso2: "SM", dial: "378", currency: "EUR" },
  { name: "Sao Tome and Principe", iso2: "ST", dial: "239", currency: "STN", aliases: ["são tomé and príncipe", "sao tome"] },
  { name: "Saudi Arabia", iso2: "SA", dial: "966", currency: "SAR", aliases: ["ksa"] },
  { name: "Senegal", iso2: "SN", dial: "221", currency: "XOF" },
  { name: "Serbia", iso2: "RS", dial: "381", currency: "RSD" },
  { name: "Seychelles", iso2: "SC", dial: "248", currency: "SCR" },
  { name: "Sierra Leone", iso2: "SL", dial: "232", currency: "SLE" },
  { name: "Singapore", iso2: "SG", dial: "65", currency: "SGD" },
  { name: "Slovakia", iso2: "SK", dial: "421", currency: "EUR" },
  { name: "Slovenia", iso2: "SI", dial: "386", currency: "EUR" },
  { name: "Solomon Islands", iso2: "SB", dial: "677", currency: "SBD" },
  { name: "Somalia", iso2: "SO", dial: "252", currency: "SOS" },
  { name: "South Africa", iso2: "ZA", dial: "27", currency: "ZAR" },
  { name: "South Korea", iso2: "KR", dial: "82", currency: "KRW", aliases: ["korea", "republic of korea", "rok"] },
  { name: "South Sudan", iso2: "SS", dial: "211", currency: "SSP" },
  { name: "Spain", iso2: "ES", dial: "34", currency: "EUR" },
  { name: "Sri Lanka", iso2: "LK", dial: "94", currency: "LKR" },
  { name: "Sudan", iso2: "SD", dial: "249", currency: "SDG" },
  { name: "Suriname", iso2: "SR", dial: "597", currency: "SRD" },
  { name: "Sweden", iso2: "SE", dial: "46", currency: "SEK" },
  { name: "Switzerland", iso2: "CH", dial: "41", currency: "CHF" },
  { name: "Syria", iso2: "SY", dial: "963", currency: "SYP", aliases: ["syrian arab republic"] },
  { name: "Tajikistan", iso2: "TJ", dial: "992", currency: "TJS" },
  { name: "Tanzania", iso2: "TZ", dial: "255", currency: "TZS", aliases: ["united republic of tanzania"] },
  { name: "Thailand", iso2: "TH", dial: "66", currency: "THB" },
  { name: "Timor-Leste", iso2: "TL", dial: "670", currency: "USD", aliases: ["east timor"] },
  { name: "Togo", iso2: "TG", dial: "228", currency: "XOF" },
  { name: "Tonga", iso2: "TO", dial: "676", currency: "TOP" },
  { name: "Trinidad and Tobago", iso2: "TT", dial: "1", currency: "TTD", aliases: ["trinidad"] },
  { name: "Tunisia", iso2: "TN", dial: "216", currency: "TND" },
  { name: "Turkey", iso2: "TR", dial: "90", currency: "TRY", aliases: ["türkiye", "turkiye"] },
  { name: "Turkmenistan", iso2: "TM", dial: "993", currency: "TMT" },
  { name: "Tuvalu", iso2: "TV", dial: "688", currency: "AUD" },
  { name: "Uganda", iso2: "UG", dial: "256", currency: "UGX" },
  { name: "Ukraine", iso2: "UA", dial: "380", currency: "UAH" },
  { name: "United Arab Emirates", iso2: "AE", dial: "971", currency: "AED", aliases: ["uae", "emirates"] },
  { name: "United Kingdom", iso2: "GB", dial: "44", currency: "GBP", aliases: ["uk", "great britain", "britain", "england"] },
  { name: "United States", iso2: "US", dial: "1", currency: "USD", aliases: ["usa", "united states of america", "america"] },
  { name: "Uruguay", iso2: "UY", dial: "598", currency: "UYU" },
  { name: "Uzbekistan", iso2: "UZ", dial: "998", currency: "UZS" },
  { name: "Vanuatu", iso2: "VU", dial: "678", currency: "VUV" },
  { name: "Vatican City", iso2: "VA", dial: "379", currency: "EUR", aliases: ["holy see", "vatican"] },
  { name: "Venezuela", iso2: "VE", dial: "58", currency: "VES", aliases: ["venezuela bolivarian republic of"] },
  { name: "Vietnam", iso2: "VN", dial: "84", currency: "VND", aliases: ["viet nam"] },
  { name: "Yemen", iso2: "YE", dial: "967", currency: "YER" },
  { name: "Zambia", iso2: "ZM", dial: "260", currency: "ZMW" },
  { name: "Zimbabwe", iso2: "ZW", dial: "263", currency: "ZWG" },
];

export const COUNTRY_OPTIONS = COUNTRIES.map((country) => ({
  country: country.name,
  iso2: country.iso2,
  dial: country.dial,
  currency: country.currency,
}));

const COUNTRY_BY_KEY = new Map<string, CountryRecord>();

function countryKey(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

for (const country of COUNTRIES) {
  COUNTRY_BY_KEY.set(countryKey(country.name), country);
  COUNTRY_BY_KEY.set(country.iso2.toLowerCase(), country);
  for (const alias of country.aliases ?? []) {
    COUNTRY_BY_KEY.set(countryKey(alias), country);
  }
}

const DIAL_CODES = [...new Set(COUNTRIES.map((country) => country.dial))].sort((a, b) => b.length - a.length || a.localeCompare(b));

/** Most common default when several countries share one dial code. */
const DIAL_PRIMARY_ISO: Record<string, string> = {
  "1": "US",
  "7": "RU",
  "44": "GB",
};

const COUNTRIES_BY_DIAL = new Map<string, CountryRecord[]>();
for (const country of COUNTRIES) {
  const list = COUNTRIES_BY_DIAL.get(country.dial) ?? [];
  list.push(country);
  COUNTRIES_BY_DIAL.set(country.dial, list);
}

export function findCountry(value: string | null | undefined) {
  const raw = (value ?? "").trim();
  if (!raw) return undefined;
  return COUNTRY_BY_KEY.get(countryKey(raw)) ?? COUNTRY_BY_KEY.get(raw.toLowerCase());
}

export function matchDialCode(value: string | null | undefined) {
  const digitsOnly = (value ?? "").replace(/\D+/g, "");
  if (!digitsOnly) return "";
  if (COUNTRIES.some((country) => country.dial === digitsOnly)) return digitsOnly;
  return DIAL_CODES.find((dial) => digitsOnly.startsWith(dial)) ?? "";
}

export function countriesForDial(dial: string) {
  return COUNTRIES_BY_DIAL.get(dial) ?? [];
}

export function defaultCountryForDial(dial: string) {
  const matches = countriesForDial(dial);
  if (matches.length === 0) return undefined;
  const primaryIso = DIAL_PRIMARY_ISO[dial];
  if (primaryIso) {
    const primary = matches.find((country) => country.iso2 === primaryIso);
    if (primary) return primary;
  }
  return matches[0];
}

/**
 * Resolve a typed phone country code to a country once the digits form a
 * complete known dial code. Shared codes keep the current country when it
 * already uses that code; otherwise they pick the most common default.
 * Incomplete prefixes return undefined so the country field stays put.
 */
export function countryForDialCode(dial: string | null | undefined, currentCountry?: string | null) {
  const code = (dial ?? "").replace(/\D+/g, "");
  if (!code || !COUNTRIES_BY_DIAL.has(code)) return undefined;
  const current = findCountry(currentCountry);
  if (current && current.dial === code) return current;
  return defaultCountryForDial(code);
}

export function currencyForDial(dial: string) {
  const primaryIso = DIAL_PRIMARY_ISO[dial];
  if (primaryIso) return findCountry(primaryIso)?.currency;
  return defaultCountryForDial(dial)?.currency ?? COUNTRIES.find((country) => country.dial === dial)?.currency;
}

export function uniqueCountryCurrencies() {
  return [...new Set(COUNTRIES.map((country) => country.currency))].sort();
}

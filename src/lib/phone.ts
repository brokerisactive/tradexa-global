import { COUNTRIES, matchDialCode } from "./countries.ts";

/** ITU country calling codes are 1–4 digits. This app's list currently tops out at 3. */
export const MAX_DIAL_CODE_DIGITS = 4;

export const INVALID_COUNTRY_CODE_MESSAGE = "Enter a valid country code";

const DIAL_CODES = [...new Set(COUNTRIES.map((country) => country.dial))];
const DIAL_CODE_SET = new Set(DIAL_CODES);

export function dialDigits(value: string | null | undefined) {
  return String(value ?? "").replace(/\D+/g, "");
}

export function isKnownDialCode(value: string | null | undefined) {
  return DIAL_CODE_SET.has(dialDigits(value));
}

function hasLongerDialCode(prefix: string) {
  return DIAL_CODES.some((code) => code.length > prefix.length && code.startsWith(prefix));
}

function isDialPrefix(prefix: string) {
  return DIAL_CODES.some((code) => code.startsWith(prefix));
}

/**
 * Keep only digits, cap at a country-code length, and stop once the typed
 * digits are a complete known code that no longer code extends.
 * Pasted international numbers collapse to that leading dial code.
 */
export function sanitizeDialCodeInput(value: string | null | undefined) {
  const digits = dialDigits(value);
  let accepted = "";
  for (const digit of digits) {
    if (accepted && isKnownDialCode(accepted) && !hasLongerDialCode(accepted)) break;
    if (accepted.length >= MAX_DIAL_CODE_DIGITS) break;
    accepted += digit;
  }
  return accepted;
}

export function formatDialCode(value: string | null | undefined) {
  const digits = sanitizeDialCodeInput(value);
  return digits ? `+${digits}` : "+";
}

/** Incomplete prefixes stay quiet; unknown codes show the inline error. */
export function dialCodeFieldError(value: string | null | undefined) {
  const digits = sanitizeDialCodeInput(value);
  if (!digits) return null;
  if (isKnownDialCode(digits) || isDialPrefix(digits)) return null;
  return INVALID_COUNTRY_CODE_MESSAGE;
}

export function localPhoneFromStored(phone: string | null | undefined, dial: string | null | undefined) {
  const digits = dialDigits(phone);
  const code = dialDigits(dial);
  if (code && digits.startsWith(code) && digits.length > code.length) return digits.slice(code.length);
  return digits;
}

/**
 * Keep the national number in its own field. A pasted international value
 * drops the leading + / 00 and the matching country code.
 */
export function sanitizeLocalPhoneInput(value: string | null | undefined, dial: string | null | undefined) {
  const raw = String(value ?? "").trim();
  const digits = dialDigits(raw);
  const code = sanitizeDialCodeInput(dial);
  const international = raw.startsWith("+") || raw.startsWith("00");
  if (international && code && digits.startsWith(code) && digits.length > code.length) {
    return digits.slice(code.length);
  }
  if (international) {
    const matched = matchDialCode(digits);
    if (matched && digits.startsWith(matched) && digits.length > matched.length) {
      return digits.slice(matched.length);
    }
  }
  return digits;
}

export function normalizeSignupPhone(phoneCountryCode: unknown, phone: unknown) {
  const code = dialDigits(String(phoneCountryCode ?? ""));
  if (!isKnownDialCode(code)) {
    throw new Error(INVALID_COUNTRY_CODE_MESSAGE);
  }

  let local = dialDigits(String(phone ?? ""));
  if (local.startsWith(code) && local.length > code.length) {
    local = local.slice(code.length);
  }
  if (!local) {
    throw new Error("Please fill all required fields, including the phone number.");
  }

  return {
    phoneCountryCode: code,
    phone: `+${code}${local}`,
  };
}

export function maybeNormalizeSignupPhone(phoneCountryCode: unknown, phone: unknown) {
  const code = String(phoneCountryCode ?? "").trim();
  const number = String(phone ?? "").trim();
  if (!code && !number) return null;
  return normalizeSignupPhone(phoneCountryCode, phone);
}

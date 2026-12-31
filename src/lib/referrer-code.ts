/** Shared referrer-code rules for registration, Admin creation, and lookup. */

export function normalizeReferrerCode(value: string | null | undefined) {
  return String(value ?? "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase();
}

export function isAlphanumericReferrerCode(value: string | null | undefined) {
  const code = normalizeReferrerCode(value);
  return code.length >= 4 && /^[A-Z0-9]+$/.test(code);
}

export function assertAlphanumericReferrerCode(value: string | null | undefined) {
  const code = normalizeReferrerCode(value);
  if (code.length < 4) throw new Error("Enter a valid referrer code.");
  return code;
}

/** Keep the caret on the same kept character after stripping and uppercasing. */
export function referrerCursorAfterNormalize(raw: string, cursor: number) {
  return normalizeReferrerCode(raw.slice(0, Math.max(0, cursor))).length;
}

import { normalizeReferrerCode } from "./referrer-code.ts";

export const REFERRER_EXAMPLE_SETTING_KEY = "referrer_code_example";

export type ReferrerExampleOption = {
  id: string;
  adminName: string;
  code: string;
};

/** Display-only hint. Empty or missing codes produce no hint. */
export function referrerExampleHint(code: string | null | undefined) {
  const normalized = normalizeReferrerCode(code);
  return normalized ? `Example: ${normalized}` : null;
}

export function publicReferrerExample(code: string | null | undefined) {
  const normalized = normalizeReferrerCode(code);
  return normalized || null;
}

import { createHash, randomInt, timingSafeEqual } from "node:crypto";

export const ADMIN_VERIFY_CODE_TTL_MS = 10 * 60 * 1000;
export const ADMIN_VERIFY_CODE_MAX_ATTEMPTS = 5;

export type AdminVerifyRecord = {
  hash: string;
  attempts: number;
};

export function generateAdminVerifyCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function normalizeAdminVerifyCode(value: string): string {
  return value.trim();
}

export function isAdminVerifyCode(value: string): boolean {
  return /^\d{6}$/.test(normalizeAdminVerifyCode(value));
}

export function hashAdminVerifyCode(email: string, code: string): string {
  return createHash("sha256")
    .update(`${email.trim().toLowerCase()}:${normalizeAdminVerifyCode(code)}`)
    .digest("hex");
}

export function adminVerifyIdentifier(email: string): string {
  return `admin-create:${email.trim().toLowerCase()}`;
}

export function encodeAdminVerifyRecord(record: AdminVerifyRecord): string {
  return JSON.stringify(record);
}

export function decodeAdminVerifyRecord(value: string): AdminVerifyRecord | null {
  try {
    const parsed = JSON.parse(value) as Partial<AdminVerifyRecord>;
    if (typeof parsed.hash !== "string" || typeof parsed.attempts !== "number") return null;
    return { hash: parsed.hash, attempts: parsed.attempts };
  } catch {
    return null;
  }
}

export function adminVerifyCodesMatch(email: string, code: string, hash: string): boolean {
  const actual = Buffer.from(hashAdminVerifyCode(email, code), "hex");
  const expected = Buffer.from(hash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

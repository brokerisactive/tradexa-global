/** Client email-verification link rules. Tokens last 24 hours and work once. */

export const VERIFY_LINK_TTL_SEC = 24 * 60 * 60;
export const VERIFY_RESEND_COOLDOWN_MS = 60_000;
export const VERIFY_CALLBACK_PATH = "/verify-email";

export function hashVerifyToken(token: string) {
  return token.trim();
}

export function resendWaitMs(lastSentAt: Date | string | null | undefined, now = new Date()) {
  if (!lastSentAt) return 0;
  const last = lastSentAt instanceof Date ? lastSentAt.getTime() : Date.parse(String(lastSentAt));
  if (!Number.isFinite(last)) return 0;
  return Math.max(0, VERIFY_RESEND_COOLDOWN_MS - (now.getTime() - last));
}

export function rewriteVerifyUrl(url: string, publicOrigin?: string | null) {
  const origin = (publicOrigin ?? "").trim().replace(/\/+$/, "");
  if (!origin) return url;
  try {
    const next = new URL(url);
    const base = new URL(origin);
    next.protocol = base.protocol;
    next.hostname = base.hostname;
    next.port = base.port;
    return next.toString();
  } catch {
    return url;
  }
}

export function verifyErrorMessage(code: string | null | undefined) {
  const value = String(code ?? "").toUpperCase();
  if (value === "TOKEN_EXPIRED") return "This verification link has expired. Request a new link to finish opening your account.";
  if (value === "TOKEN_USED" || value === "INVALID_TOKEN") {
    return "This verification link is invalid or has already been used. Request a new link to finish opening your account.";
  }
  if (value === "USER_NOT_FOUND") return "That account could not be found. Open an account again or request a new link.";
  return "This verification link could not be used. Request a new link to finish opening your account.";
}

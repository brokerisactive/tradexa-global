/**
 * Verification mail for email/password accounts.
 *
 * Real mail goes out when RESEND_API_KEY is set. Without it (local preview),
 * the latest link is kept so the sign-up screen can show it.
 */
import { rewriteVerifyUrl, VERIFY_CALLBACK_PATH } from "@/lib/auth/email-verify-link";
import { recordVerificationSend } from "@/lib/auth/email-verify-link.server";

const globalRef = globalThis as typeof globalThis & {
  __tradexaVerifyLinks__?: Map<string, string>;
};

function links() {
  globalRef.__tradexaVerifyLinks__ ??= new Map();
  return globalRef.__tradexaVerifyLinks__;
}

export function lastVerifyLink(email: string): string | null {
  return links().get(email.trim().toLowerCase()) ?? null;
}

export function publicVerifyUrl(url: string) {
  return rewriteVerifyUrl(url, process.env.BETTER_AUTH_URL);
}

export async function deliverVerification(email: string, url: string) {
  const key = email.trim().toLowerCase();
  const publicUrl = publicVerifyUrl(url);
  links().set(key, publicUrl);
  await recordVerificationSend(key).catch(() => undefined);

  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    console.info(`[tradexa] verify ${key} → ${publicUrl}`);
    return;
  }

  const from = process.env.VERIFY_FROM?.trim() || "Tradexa Global <onboarding@resend.dev>";
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [email],
      subject: "Open your Tradexa Global account",
      html: `<p>Use this link to verify your email and open your Tradexa Global account. The link works once and expires in 24 hours.</p><p><a href="${publicUrl}">Open an account</a></p>`,
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Could not send the verification email (${res.status}): ${body.slice(0, 180)}`);
  }
}

export { VERIFY_CALLBACK_PATH };

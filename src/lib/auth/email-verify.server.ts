/**
 * Verification mail for email/password accounts.
 *
 * Real mail goes out when RESEND_API_KEY is set. Without it (local preview),
 * the latest link is kept so the sign-up screen can show it.
 */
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

export async function deliverVerification(email: string, url: string) {
  const key = email.trim().toLowerCase();
  links().set(key, url);

  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    console.info(`[tradexa] verify ${key} → ${url}`);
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
      subject: "Verify your Tradexa Global account",
      html: `<p>Confirm your email to open the desk.</p><p><a href="${url}">Verify email</a></p>`,
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Could not send the verification email (${res.status}): ${body.slice(0, 180)}`);
  }
}

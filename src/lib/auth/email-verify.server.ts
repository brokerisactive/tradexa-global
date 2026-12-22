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

const FORWARD_HEADERS = [
  "host",
  "x-forwarded-host",
  "x-forwarded-proto",
  "x-forwarded-for",
  "origin",
] as const;

/**
 * Copy host headers so Better Auth can build the verify URL, but drop the
 * current session. A signed-in technician creating an Admin must not send
 * verification as themselves — Better Auth rejects that as an email mismatch.
 */
export function headersForVerificationSend(source?: Headers | null): Headers {
  const headers = new Headers();
  if (source) {
    for (const key of FORWARD_HEADERS) {
      const value = source.get(key);
      if (value) headers.set(key, value);
    }
  }
  if (!headers.has("host") && !headers.has("x-forwarded-host")) {
    headers.set("host", "localhost:8080");
  }
  return headers;
}

export type VerificationDispatch = {
  mailed: boolean;
  link: string | null;
};

/** Send the same Better Auth verification link used by client sign-up. */
export async function sendAccountVerification(
  email: string,
  callbackURL = "/desk",
): Promise<VerificationDispatch> {
  const address = email.trim().toLowerCase();
  const { getRequest } = await import("@tanstack/react-start/server");
  const { auth } = await import("@/lib/auth/server");
  const incoming = getRequest();
  await auth.api.sendVerificationEmail({
    body: { email: address, callbackURL },
    headers: headersForVerificationSend(incoming?.headers ?? null),
  });
  const mailed = Boolean(process.env.RESEND_API_KEY?.trim());
  return {
    mailed,
    link: mailed ? null : lastVerifyLink(address),
  };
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

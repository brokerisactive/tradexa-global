/**
 * Password mail through the same Resend setup as verification (`VERIFY_FROM`).
 * Preview keeps the latest reset link so the technician flow can still be checked
 * when RESEND_API_KEY is unset. Notices never include the password.
 */
const globalRef = globalThis as typeof globalThis & {
  __tradexaResetLinks__?: Map<string, string>;
};

function links() {
  globalRef.__tradexaResetLinks__ ??= new Map();
  return globalRef.__tradexaResetLinks__;
}

export function lastResetLink(email: string): string | null {
  return links().get(email.trim().toLowerCase()) ?? null;
}

function fromAddress() {
  return process.env.VERIFY_FROM?.trim() || "Tradexa Global <onboarding@resend.dev>";
}

async function sendResendEmail(input: { to: string; subject: string; html: string }) {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    console.info(`[tradexa] mail ${input.to} → ${input.subject}`);
    return { mailed: false };
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: fromAddress(),
      to: [input.to],
      subject: input.subject,
      html: input.html,
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Could not send the email (${res.status}): ${body.slice(0, 180)}`);
  }
  return { mailed: true };
}

export async function deliverPasswordReset(email: string, url: string) {
  const key = email.trim().toLowerCase();
  links().set(key, url);
  await sendResendEmail({
    to: email,
    subject: "Reset your Tradexa Global password",
    html: `<p>Use this link to choose a new password.</p><p><a href="${url}">Reset password</a></p><p>If you did not ask for this, you can ignore the email.</p>`,
  });
}

export async function deliverPasswordChangedNotice(email: string) {
  await sendResendEmail({
    to: email,
    subject: "Your Tradexa Global password was changed by support",
    html: `<p>Support changed the password on your Tradexa Global account.</p><p>This email does not include the password. If you did not ask support to do this, contact Tradexa Global support.</p>`,
  });
}

/**
 * Deposit notices through the same Resend setup as verification (`VERIFY_FROM`).
 * Preview logs the message when RESEND_API_KEY is unset.
 */

function fromAddress() {
  return process.env.VERIFY_FROM?.trim() || "Tradexa Global <onboarding@resend.dev>";
}

export function appOrigin() {
  const explicit = process.env.BETTER_AUTH_URL?.trim() || process.env.APP_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");
  const vercel = process.env.VERCEL_URL?.trim();
  if (vercel) return `https://${vercel.replace(/\/+$/, "")}`;
  return "http://127.0.0.1:8080";
}

export async function sendDepositEmail(input: { to: string; subject: string; html: string }) {
  const to = input.to.trim();
  if (!to) return { mailed: false };
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    console.info(`[tradexa] deposit mail ${to} → ${input.subject}`);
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
      to: [to],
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

export function depositRequestEmailHtml(input: {
  clientName: string;
  ref: string;
  currency: string;
  amount: number;
  method: string;
  link: string;
}) {
  return `
    <p>A Client created a deposit request.</p>
    <p>Client: ${escapeHtml(input.clientName)}</p>
    <p>Reference: ${escapeHtml(input.ref)}</p>
    <p>Currency: ${escapeHtml(input.currency)}</p>
    <p>Amount: ${escapeHtml(String(input.amount))}</p>
    <p>Payment method: ${escapeHtml(input.method)}</p>
    <p><a href="${escapeHtml(input.link)}">Open the deposit request</a></p>
  `;
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

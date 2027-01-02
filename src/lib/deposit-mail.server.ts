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

export function clientDepositCreatedEmailHtml(input: {
  ref: string;
  currency: string;
  amount: number;
  method: string;
  status: string;
  link: string;
  paymentLabel?: string | null;
  paymentDetails?: string | null;
  paymentWindowHours?: number | null;
}) {
  const details = (input.paymentDetails ?? "").trim();
  const hours = input.paymentWindowHours;
  const paymentBlock = details
    ? `
    <p>Payment details:</p>
    ${input.paymentLabel ? `<p>${escapeHtml(input.paymentLabel)}</p>` : ""}
    <p>${escapeHtml(details).replaceAll("\n", "<br />")}</p>
    ${
      hours
        ? `<p>This deposit request is available for only ${hours} ${hours === 1 ? "hour" : "hours"}. Complete payment within that window and upload the receipt.</p>`
        : ""
    }
  `
    : `<p>Payment details will be provided shortly.</p>`;
  return `
    <p>Your deposit request was created.</p>
    <p>Reference: ${escapeHtml(input.ref)}</p>
    <p>Currency: ${escapeHtml(input.currency)}</p>
    <p>Amount: ${escapeHtml(String(input.amount))}</p>
    <p>Payment method: ${escapeHtml(input.method)}</p>
    <p>Status: ${escapeHtml(input.status)}</p>
    ${paymentBlock}
    <p><a href="${escapeHtml(input.link)}">Open the deposit page</a></p>
  `;
}

export function clientDepositReceiptEmailHtml(input: {
  ref: string;
  currency: string;
  amount: number;
  uploadedAt: string;
  link: string;
}) {
  return `
    <p>Payment receipt received – pending verification and confirmation.</p>
    <p>Reference: ${escapeHtml(input.ref)}</p>
    <p>Currency: ${escapeHtml(input.currency)}</p>
    <p>Amount: ${escapeHtml(String(input.amount))}</p>
    <p>Upload time: ${escapeHtml(input.uploadedAt)}</p>
    <p><a href="${escapeHtml(input.link)}">Open the deposit request details</a></p>
  `;
}

export function clientDepositConfirmedEmailHtml(input: {
  ref: string;
  currency: string;
  amount: number;
  availableBalance: number;
  walletLink: string;
}) {
  return `
    <p>Payment confirmed.</p>
    <p>Reference: ${escapeHtml(input.ref)}</p>
    <p>Currency: ${escapeHtml(input.currency)}</p>
    <p>Amount credited: ${escapeHtml(String(input.amount))}</p>
    <p>New available balance: ${escapeHtml(input.currency)} ${escapeHtml(String(input.availableBalance))}</p>
    <p><a href="${escapeHtml(input.walletLink)}">Open My Wallet</a></p>
  `;
}

export function clientDepositRejectedEmailHtml(input: {
  ref: string;
  currency: string;
  amount: number;
  reason: string;
  link: string;
}) {
  return `
    <p>Your deposit request was rejected.</p>
    <p>Reference: ${escapeHtml(input.ref)}</p>
    <p>Currency: ${escapeHtml(input.currency)}</p>
    <p>Amount: ${escapeHtml(String(input.amount))}</p>
    <p>Reason: ${escapeHtml(input.reason)}</p>
    <p><a href="${escapeHtml(input.link)}">Open the deposit request details</a></p>
  `;
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

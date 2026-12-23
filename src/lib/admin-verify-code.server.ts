import { getSql } from "@/lib/db";
import {
  ADMIN_VERIFY_CODE_MAX_ATTEMPTS,
  ADMIN_VERIFY_CODE_TTL_MS,
  adminVerifyCodesMatch,
  adminVerifyIdentifier,
  decodeAdminVerifyRecord,
  encodeAdminVerifyRecord,
  generateAdminVerifyCode,
  hashAdminVerifyCode,
  isAdminVerifyCode,
  normalizeAdminVerifyCode,
} from "@/lib/admin-verify-code";

const previewCodes = globalThis as typeof globalThis & {
  __tradexaAdminVerifyCodes__?: Map<string, string>;
};

function codes() {
  previewCodes.__tradexaAdminVerifyCodes__ ??= new Map();
  return previewCodes.__tradexaAdminVerifyCodes__;
}

export function lastAdminVerifyCode(email: string): string | null {
  return codes().get(email.trim().toLowerCase()) ?? null;
}

async function deliverAdminVerifyCode(email: string, code: string) {
  const key = email.trim().toLowerCase();
  codes().set(key, code);

  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    console.info(`[tradexa] admin verify code ${key} → ${code}`);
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
      subject: "Your Tradexa Global admin verification code",
      html: `<p>Use this code to confirm the admin email before the account is created.</p><p><strong>${code}</strong></p><p>This code expires in 10 minutes.</p>`,
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Could not send the verification email (${res.status}): ${body.slice(0, 180)}`);
  }
}

export async function issueAdminVerifyCode(emailInput: string): Promise<{
  email: string;
  mailed: boolean;
  previewCode: string | null;
}> {
  const sql = await getSql();
  const email = emailInput.trim().toLowerCase();
  const existing = await sql<{ id: string }>`select id from "user" where email = ${email}`;
  if (existing[0]) throw new Error("That email is already registered.");

  const code = generateAdminVerifyCode();
  const identifier = adminVerifyIdentifier(email);
  await sql`delete from "verification" where identifier = ${identifier}`;
  await sql.query(
    `
    insert into "verification" (id, identifier, value, "expiresAt", "createdAt", "updatedAt")
    values ($1, $2, $3, $4, now(), now())
    `,
    [
      crypto.randomUUID(),
      identifier,
      encodeAdminVerifyRecord({ hash: hashAdminVerifyCode(email, code), attempts: 0 }),
      new Date(Date.now() + ADMIN_VERIFY_CODE_TTL_MS).toISOString(),
    ],
  );
  await deliverAdminVerifyCode(email, code);

  const mailed = Boolean(process.env.RESEND_API_KEY?.trim());
  return {
    email,
    mailed,
    previewCode: mailed ? null : code,
  };
}

export async function consumeAdminVerifyCode(emailInput: string, codeInput: string): Promise<void> {
  const sql = await getSql();
  const email = emailInput.trim().toLowerCase();
  const code = normalizeAdminVerifyCode(codeInput);
  if (!isAdminVerifyCode(code)) {
    throw new Error("Enter the 6-digit verification code.");
  }

  const identifier = adminVerifyIdentifier(email);
  const rows = await sql<{ id: string; value: string; expiresAt: string | Date }>`
    select id, value, "expiresAt"
    from "verification"
    where identifier = ${identifier}
    order by "createdAt" desc
    limit 1
  `;
  const row = rows[0];
  if (!row) throw new Error("Send a verification code to that email first.");

  const expiresAt = new Date(row.expiresAt).getTime();
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
    await sql`delete from "verification" where identifier = ${identifier}`;
    throw new Error("That verification code has expired. Send a new code.");
  }

  const record = decodeAdminVerifyRecord(row.value);
  if (!record) {
    await sql`delete from "verification" where identifier = ${identifier}`;
    throw new Error("That verification code is invalid. Send a new code.");
  }

  if (!adminVerifyCodesMatch(email, code, record.hash)) {
    const attempts = record.attempts + 1;
    if (attempts >= ADMIN_VERIFY_CODE_MAX_ATTEMPTS) {
      await sql`delete from "verification" where identifier = ${identifier}`;
      throw new Error("Too many incorrect codes. Send a new verification code.");
    }
    await sql`
      update "verification"
      set value = ${encodeAdminVerifyRecord({ hash: record.hash, attempts })}, "updatedAt" = now()
      where id = ${row.id}
    `;
    throw new Error("That verification code is incorrect.");
  }

  await sql`delete from "verification" where identifier = ${identifier}`;
  codes().delete(email);
}

import { createHash } from "node:crypto";
import { getSql } from "@/lib/db";
import { resendWaitMs } from "@/lib/auth/email-verify-link";

function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function isVerifyTokenUsed(token: string) {
  const sql = await getSql();
  const rows = await sql<{ token_hash: string }>`
    select token_hash from email_verification_uses where token_hash = ${tokenHash(token)}
  `;
  return Boolean(rows[0]);
}

export async function markVerifyTokenUsed(token: string, email: string) {
  const sql = await getSql();
  await sql.query(
    `
    insert into email_verification_uses (token_hash, email)
    values ($1, $2)
    on conflict (token_hash) do nothing
    `,
    [tokenHash(token), email.trim().toLowerCase()],
  );
}

export async function assertResendAllowed(email: string) {
  const sql = await getSql();
  const key = email.trim().toLowerCase();
  const rows = await sql<{ last_sent_at: Date | string }>`
    select last_sent_at from verification_resend_limits where email = ${key}
  `;
  const wait = resendWaitMs(rows[0]?.last_sent_at ?? null);
  if (wait > 0) {
    throw new Error(`Wait ${Math.ceil(wait / 1000)} seconds before requesting another link.`);
  }
}

export async function recordVerificationSend(email: string) {
  const sql = await getSql();
  const key = email.trim().toLowerCase();
  await sql.query(
    `
    insert into verification_resend_limits (email, last_sent_at, send_count)
    values ($1, now(), 1)
    on conflict (email) do update
      set last_sent_at = now(),
          send_count = verification_resend_limits.send_count + 1
    `,
    [key],
  );
}

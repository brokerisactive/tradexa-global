import { createServerFn } from "@tanstack/react-start";
import { lastVerifyLink } from "@/lib/auth/email-verify.server";
import { VERIFY_CALLBACK_PATH } from "@/lib/auth/email-verify-link";
import { assertResendAllowed } from "@/lib/auth/email-verify-link.server";

export const peekVerifyLink = createServerFn({ method: "GET" })
  .validator((data: { email: string }) => {
    const email = String(data?.email ?? "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email.");
    return { email };
  })
  .handler(async ({ data }) => {
    if (process.env.RESEND_API_KEY?.trim()) return { link: null as string | null, mailed: true };
    return { link: lastVerifyLink(data.email), mailed: false };
  });

export const resendClientVerification = createServerFn({ method: "POST" })
  .validator((data: { email: string }) => {
    const email = String(data?.email ?? "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email.");
    return { email };
  })
  .handler(async ({ data }) => {
    await assertResendAllowed(data.email);
    const { auth } = await import("@/lib/auth/server");
    const { getRequest } = await import("@tanstack/react-start/server");
    await auth.api.sendVerificationEmail({
      body: { email: data.email, callbackURL: VERIFY_CALLBACK_PATH },
      headers: getRequest()?.headers,
    });
    return { ok: true };
  });

export const correctPendingEmail = createServerFn({ method: "POST" })
  .validator((data: { currentEmail: string; nextEmail: string }) => {
    const currentEmail = String(data?.currentEmail ?? "").trim().toLowerCase();
    const nextEmail = String(data?.nextEmail ?? "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(currentEmail) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
      throw new Error("Enter a valid email.");
    }
    return { currentEmail, nextEmail };
  })
  .handler(async ({ data }) => {
    if (data.currentEmail === data.nextEmail) return { email: data.nextEmail };
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const current = await sql<{ id: string; emailVerified: boolean }>`
      select id, "emailVerified" from "user" where lower(email) = ${data.currentEmail}
    `;
    if (!current[0] || current[0].emailVerified) throw new Error("That pending account could not be updated.");
    const taken = await sql<{ id: string }>`select id from "user" where lower(email) = ${data.nextEmail}`;
    if (taken[0]) throw new Error("That email is already registered.");
    await sql.query(`update "user" set email = $2, "updatedAt" = now() where id = $1`, [current[0].id, data.nextEmail]);
    await assertResendAllowed(data.nextEmail);
    const { auth } = await import("@/lib/auth/server");
    const { getRequest } = await import("@tanstack/react-start/server");
    await auth.api.sendVerificationEmail({
      body: { email: data.nextEmail, callbackURL: VERIFY_CALLBACK_PATH },
      headers: getRequest()?.headers,
    });
    return { email: data.nextEmail };
  });

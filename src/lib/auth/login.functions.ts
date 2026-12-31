import { createServerFn } from "@tanstack/react-start";
import { getSql } from "@/lib/db";
import { isGoogleOAuthConfigured } from "@/lib/auth/google-oauth";
import { assertReferrerCode } from "@/lib/auth/referrer.server";
import { normalizeReferrerCode } from "@/lib/referrer-code";
import {
  encodeOauthSignupDraft,
  OAUTH_SIGNUP_COOKIE,
  OAUTH_SIGNUP_MAX_AGE_SEC,
  type OauthSignupDraft,
} from "@/lib/auth/oauth-signup";

function digits(value: string) {
  return value.replace(/\D+/g, "");
}

/** Map email, username, or phone to the Better Auth email used by sign-in. */
export const resolveLoginEmail = createServerFn({ method: "POST" })
  .validator((data: { identifier: string }) => ({
    identifier: String(data?.identifier ?? "").trim(),
  }))
  .handler(async ({ data }) => {
    const identifier = data.identifier;
    if (!identifier) return { email: identifier };
    const sql = await getSql();
    const lowered = identifier.toLowerCase();
    const phone = digits(identifier);

    const rows = await sql<{ email: string }>`
      select email from "user"
      where lower(email) = ${lowered}
         or lower(coalesce(username, '')) = ${lowered}
         or (
           ${phone} <> ''
           and regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g') = ${phone}
         )
      limit 1
    `;
    return { email: rows[0]?.email ?? identifier };
  });

export const checkReferrerCode = createServerFn({ method: "POST" })
  .validator((data: { code: string }) => ({
    code: normalizeReferrerCode(data?.code),
  }))
  .handler(async ({ data }) => assertReferrerCode(data.code));

/** Whether the login/signup UI should render Continue with Google. */
export const getGoogleSignInEnabled = createServerFn({ method: "GET" }).handler(async () => {
  return { enabled: isGoogleOAuthConfigured() };
});

/**
 * Persist signup fields (especially the referrer code) across the Google
 * OAuth redirect. The cookie is short-lived and HttpOnly.
 */
export const stashOauthSignup = createServerFn({ method: "POST" })
  .validator((data: OauthSignupDraft) => data ?? {})
  .handler(async ({ data }) => {
    const encoded = encodeOauthSignupDraft(data);
    const { setCookie } = await import("@tanstack/react-start/server");
    if (!encoded) {
      setCookie(OAUTH_SIGNUP_COOKIE, "", {
        path: "/",
        httpOnly: true,
        secure: true,
        sameSite: "lax",
        maxAge: 0,
      });
      return { ok: true };
    }
    if (data.referrerCode) {
      await assertReferrerCode(normalizeReferrerCode(data.referrerCode));
    }
    setCookie(OAUTH_SIGNUP_COOKIE, encoded, {
      path: "/",
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      maxAge: OAUTH_SIGNUP_MAX_AGE_SEC,
    });
    return { ok: true };
  });

export const saveSignupReferrer = createServerFn({ method: "POST" })
  .validator((data: { email: string; code: string }) => ({
    email: String(data?.email ?? "").trim().toLowerCase(),
    code: normalizeReferrerCode(data?.code),
  }))
  .handler(async ({ data }) => {
    if (!data.email || data.code.length < 4) throw new Error("Referrer code is required.");
    await assertReferrerCode(data.code);
    const sql = await getSql();
    await sql`
      update "user"
      set pending_referrer_code = ${data.code}
      where lower(email) = ${data.email}
    `;
    return { ok: true };
  });

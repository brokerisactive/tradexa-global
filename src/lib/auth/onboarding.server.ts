import { hashPassword } from "better-auth/crypto";
import { getSql, type Sql } from "@/lib/db";
import { splitDisplayName } from "@/lib/auth/oauth-signup";
import { isTechnicianIdentity } from "@/lib/technician-identity";
import {
  onboardingRedirectMessage,
  resolveOnboardingStep,
  type OnboardingStatus,
  type OnboardingStep,
} from "@/lib/auth/onboarding";
import { DEV_USER_ID } from "@/lib/auth/verify.server";
import { normalizeReferrerCode } from "@/lib/referrer-code";

type OnboardingUserRow = {
  id: string;
  name: string | null;
  email: string | null;
  username: string | null;
  firstName: string | null;
  surname: string | null;
  homeAddress: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  phone: string | null;
  phoneCountryCode: string | null;
  pending_referrer_code: string | null;
  emailVerified: boolean | null;
};

export class OnboardingRequiredError extends Error {
  readonly status = 403;
  readonly step: OnboardingStep;
  constructor(step: OnboardingStep) {
    super(onboardingRedirectMessage(step));
    this.name = "OnboardingRequiredError";
    this.step = step;
  }
}

function clip(value: string | null | undefined): string {
  return (value ?? "").trim();
}

async function readOnboardingUser(sql: Sql, userId: string): Promise<OnboardingUserRow | null> {
  const rows = await sql<OnboardingUserRow>`
    select id, name, email, username, "firstName", surname, "homeAddress", city, state, country,
           phone, "phoneCountryCode", pending_referrer_code, "emailVerified"
    from "user" where id = ${userId}
  `;
  return rows[0] ?? null;
}

async function hasCredentialPassword(sql: Sql, userId: string): Promise<boolean> {
  const rows = await sql<{ n: number | string }>`
    select count(*) as n from "account"
    where "userId" = ${userId} and "providerId" = 'credential' and password is not null
  `;
  return Number(rows[0]?.n ?? 0) > 0;
}

async function staffRole(sql: Sql, userId: string, email: string): Promise<boolean> {
  const byId = await sql<{ role: string }>`select role from staff where user_id = ${userId}`;
  if (byId[0]?.role) return true;
  if (!email) return false;
  const byEmail = await sql<{ role: string }>`
    select role from staff where lower(coalesce(email, '')) = ${email.toLowerCase()} limit 1
  `;
  return Boolean(byEmail[0]?.role);
}

async function hasAttachedReferrer(sql: Sql, userId: string): Promise<boolean> {
  const rows = await sql<{ referrer_code_id: string | null; referred_by: string | null }>`
    select referrer_code_id, referred_by from clients where user_id = ${userId} limit 1
  `;
  return Boolean(rows[0]?.referrer_code_id || rows[0]?.referred_by);
}

async function fillGoogleNames(sql: Sql, user: OnboardingUserRow): Promise<OnboardingUserRow> {
  const fromName = splitDisplayName(user.name);
  const firstName = clip(user.firstName) || fromName.firstName;
  const surname = clip(user.surname) || fromName.surname;
  if (firstName === clip(user.firstName) && surname === clip(user.surname)) return user;
  await sql.query(
    `
    update "user"
    set "firstName" = coalesce(nullif("firstName", ''), $2),
        surname = coalesce(nullif(surname, ''), $3)
    where id = $1
    `,
    [user.id, firstName || null, surname || null],
  );
  return { ...user, firstName: firstName || user.firstName, surname: surname || user.surname };
}

export async function loadOnboardingStatus(userId: string): Promise<OnboardingStatus> {
  if (userId === DEV_USER_ID) {
    return {
      step: "complete",
      email: "",
      firstName: "",
      surname: "",
      homeAddress: "",
      city: "",
      state: "",
      country: "",
      phone: "",
      phoneCountryCode: "",
      referrerCode: "",
      hasPassword: true,
      emailVerified: true,
      isStaff: false,
    };
  }

  const sql = await getSql();
  const raw = await readOnboardingUser(sql, userId);
  if (!raw) {
    return {
      step: "profile",
      email: "",
      firstName: "",
      surname: "",
      homeAddress: "",
      city: "",
      state: "",
      country: "",
      phone: "",
      phoneCountryCode: "",
      referrerCode: "",
      hasPassword: false,
      emailVerified: false,
      isStaff: false,
    };
  }

  const user = await fillGoogleNames(sql, raw);
  const email = clip(user.email);
  const isStaff =
    (await staffRole(sql, userId, email)) ||
    isTechnicianIdentity({
      email,
      username: user.username,
      name: user.name,
      firstName: user.firstName,
      surname: user.surname,
    });
  const hasPassword = await hasCredentialPassword(sql, userId);
  const emailVerified = Boolean(user.emailVerified);
  const technicianSignup = isTechnicianIdentity({
    email,
    username: user.username,
    name: user.name,
    firstName: user.firstName,
    surname: user.surname,
  });
  const attachedReferrer = await hasAttachedReferrer(sql, userId);
  const step = resolveOnboardingStep({
    isStaff,
    hasPassword,
    emailVerified,
    technicianSignup,
    firstName: user.firstName,
    surname: user.surname,
    homeAddress: user.homeAddress,
    city: user.city,
    state: user.state,
    country: user.country,
    phone: user.phone,
    phoneCountryCode: user.phoneCountryCode,
    pendingReferrerCode: user.pending_referrer_code,
    attachedReferrer,
  });

  return {
    step,
    email,
    firstName: clip(user.firstName),
    surname: clip(user.surname),
    homeAddress: clip(user.homeAddress),
    city: clip(user.city),
    state: clip(user.state),
    country: clip(user.country),
    phone: clip(user.phone),
    phoneCountryCode: clip(user.phoneCountryCode),
    referrerCode: normalizeReferrerCode(user.pending_referrer_code),
    hasPassword,
    emailVerified,
    isStaff,
  };
}

export async function assertCustomerOnboardingComplete(userId: string): Promise<OnboardingStatus> {
  const status = await loadOnboardingStatus(userId);
  if (status.step !== "complete") throw new OnboardingRequiredError(status.step);
  return status;
}

function generateUsername(first: string, surname: string) {
  const base = (first.slice(0, 4) + surname.slice(0, 4)).toLowerCase().replace(/[^a-z]/g, "") || "user";
  return base + Math.floor(1000 + Math.random() * 9000);
}

export async function completeGoogleOnboarding(
  userId: string,
  input: {
    firstName: string;
    surname: string;
    homeAddress: string;
    city: string;
    state: string;
    country: string;
    phoneCountryCode: string;
    phone: string;
    referrerCode: string;
    password: string;
    captchaToken: string;
  },
): Promise<OnboardingStatus> {
  const { assertRecaptchaToken } = await import("@/lib/auth/captcha.server");
  await assertRecaptchaToken(input.captchaToken);

  const sql = await getSql();
  const current = await loadOnboardingStatus(userId);
  if (current.isStaff) return current;
  if (current.step === "complete") return current;

  const firstName = clip(input.firstName);
  const surname = clip(input.surname);
  const homeAddress = clip(input.homeAddress);
  const city = clip(input.city);
  const state = clip(input.state);
  const country = clip(input.country);
  const phoneCountryCode = clip(input.phoneCountryCode).replace(/\D+/g, "");
  const phoneLocal = clip(input.phone).replace(/\D+/g, "");
  const phone = phoneLocal.startsWith(phoneCountryCode) ? phoneLocal : `${phoneCountryCode}${phoneLocal}`;
  const referrerCode = normalizeReferrerCode(input.referrerCode);
  const password = String(input.password ?? "");

  if (!firstName || !surname || !homeAddress || !city || !state || !country || !phoneCountryCode || !phoneLocal) {
    throw new Error("Please fill all required fields, including address, country, and phone number.");
  }

  const user = await readOnboardingUser(sql, userId);
  if (!user) throw new Error("Sign in again to finish registration.");
  const technicianSignup = isTechnicianIdentity({
    email: user.email,
    username: user.username,
    name: `${firstName} ${surname}`,
    firstName,
    surname,
  });
  if (!technicianSignup) {
    if (referrerCode.length < 4) throw new Error("Enter a valid referrer code.");
    const { assertReferrerCode } = await import("@/lib/auth/referrer.server");
    await assertReferrerCode(referrerCode);
  }

  if (!current.hasPassword) {
    if (password.length < 8) throw new Error("Password must be at least 8 characters.");
    const passwordHash = await hashPassword(password);
    await sql.query(
      `
      insert into "account" (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
      values ($1, $2, 'credential', $2, $3, now(), now())
      `,
      [crypto.randomUUID(), userId, passwordHash],
    );
  }

  const username = clip(user.username) || generateUsername(firstName, surname);
  await sql.query(
    `
    update "user"
    set name = $2,
        "firstName" = $3,
        surname = $4,
        "homeAddress" = $5,
        city = $6,
        state = $7,
        country = $8,
        "phoneCountryCode" = $9,
        phone = $10,
        username = coalesce(nullif(username, ''), $11),
        pending_referrer_code = coalesce(nullif($12, ''), pending_referrer_code),
        "updatedAt" = now()
    where id = $1
    `,
    [
      userId,
      `${firstName} ${surname}`,
      firstName,
      surname,
      homeAddress,
      city,
      state,
      country,
      phoneCountryCode,
      phone,
      username,
      technicianSignup ? "" : referrerCode,
    ],
  );

  const next = await loadOnboardingStatus(userId);
  if (next.step === "verify_email") {
    const { auth } = await import("@/lib/auth/server");
    const { getRequest } = await import("@tanstack/react-start/server");
    const request = getRequest();
    await auth.api.sendVerificationEmail({
      body: { email: next.email, callbackURL: "/verify-email" },
      headers: request?.headers,
    });
  }
  return next;
}

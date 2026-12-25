import { hashPassword } from "better-auth/crypto";
import { getSql, type Sql } from "@/lib/db";
import {
  decodeOauthSignupDraft,
  OAUTH_SIGNUP_COOKIE,
  splitDisplayName,
} from "@/lib/auth/oauth-signup";
import type { Person, Role, Viewer } from "@/lib/orders.types";
import { isTechnicianIdentity } from "@/lib/technician-identity";

const STARTING_CASH = 100_000;

type UserRow = {
  id: string;
  name: string | null;
  email: string | null;
  username?: string | null;
  firstName?: string | null;
  surname?: string | null;
  homeAddress?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  phone?: string | null;
  phoneCountryCode?: string | null;
  pending_referrer_code?: string | null;
};

function clean(value: string | null | undefined, fallback: string) {
  const text = (value ?? "").trim();
  return text || fallback;
}

async function readUser(sql: Sql, userId: string): Promise<UserRow> {
  const rows = await sql<UserRow>`
    select id, name, email, username, "firstName", surname, "homeAddress", city, state, country,
           phone, "phoneCountryCode", pending_referrer_code
    from "user" where id = ${userId}
  `;
  return rows[0] ?? { id: userId, name: "Account", email: "" };
}

async function clearOauthSignupCookie() {
  try {
    const { setCookie } = await import("@tanstack/react-start/server");
    setCookie(OAUTH_SIGNUP_COOKIE, "", {
      path: "/",
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      maxAge: 0,
    });
  } catch {
    /* no request context */
  }
}

/** Copy Google / signup-form fields onto a newly created user, then drop the cookie. */
async function applyOauthSignupDraft(sql: Sql, user: UserRow): Promise<UserRow> {
  let raw: string | undefined;
  try {
    const { getCookie } = await import("@tanstack/react-start/server");
    raw = getCookie(OAUTH_SIGNUP_COOKIE);
  } catch {
    raw = undefined;
  }
  const draft = decodeOauthSignupDraft(raw);
  const fromName = splitDisplayName(user.name);
  const firstName = (user.firstName ?? "").trim() || draft.firstName || fromName.firstName;
  const surname = (user.surname ?? "").trim() || draft.surname || fromName.surname;
  const homeAddress = (user.homeAddress ?? "").trim() || draft.homeAddress || "";
  const city = (user.city ?? "").trim() || draft.city || "";
  const state = (user.state ?? "").trim() || draft.state || "";
  const country = (user.country ?? "").trim() || draft.country || "";
  const phoneCountryCode = (user.phoneCountryCode ?? "").trim() || draft.phoneCountryCode || "";
  const phone = (user.phone ?? "").trim() || draft.phone || "";
  const pendingReferrer =
    (user.pending_referrer_code ?? "").trim().toUpperCase() || (draft.referrerCode ?? "").trim().toUpperCase();

  const changed =
    firstName !== (user.firstName ?? "").trim() ||
    surname !== (user.surname ?? "").trim() ||
    homeAddress !== (user.homeAddress ?? "").trim() ||
    city !== (user.city ?? "").trim() ||
    state !== (user.state ?? "").trim() ||
    country !== (user.country ?? "").trim() ||
    phoneCountryCode !== (user.phoneCountryCode ?? "").trim() ||
    phone !== (user.phone ?? "").trim() ||
    pendingReferrer !== (user.pending_referrer_code ?? "").trim().toUpperCase();

  if (changed) {
    await sql.query(
      `
      update "user"
      set "firstName" = coalesce(nullif("firstName", ''), $2),
          surname = coalesce(nullif(surname, ''), $3),
          "homeAddress" = coalesce(nullif("homeAddress", ''), $4),
          city = coalesce(nullif(city, ''), $5),
          state = coalesce(nullif(state, ''), $6),
          country = coalesce(nullif(country, ''), $7),
          "phoneCountryCode" = coalesce(nullif("phoneCountryCode", ''), $8),
          phone = coalesce(nullif(phone, ''), $9),
          pending_referrer_code = coalesce(nullif(pending_referrer_code, ''), $10)
      where id = $1
      `,
      [
        user.id,
        firstName || null,
        surname || null,
        homeAddress || null,
        city || null,
        state || null,
        country || null,
        phoneCountryCode || null,
        phone || null,
        pendingReferrer || null,
      ],
    );
  }
  if (raw) await clearOauthSignupCookie();
  return {
    ...user,
    firstName: firstName || user.firstName,
    surname: surname || user.surname,
    homeAddress: homeAddress || user.homeAddress,
    city: city || user.city,
    state: state || user.state,
    country: country || user.country,
    phoneCountryCode: phoneCountryCode || user.phoneCountryCode,
    phone: phone || user.phone,
    pending_referrer_code: pendingReferrer || user.pending_referrer_code,
  };
}

async function findStaffRole(sql: Sql, userId: string, email: string): Promise<Role | null> {
  const byId = await sql<{ user_id: string; role: Role }>`
    select user_id, role from staff where user_id = ${userId}
  `;
  if (byId[0]?.role) return byId[0].role;
  if (!email) return null;
  const byEmail = await sql<{ user_id: string; role: Role; name: string | null; email: string | null; referrer_code: string | null }>`
    select user_id, role, name, email, referrer_code
    from staff
    where lower(coalesce(email, '')) = ${email.toLowerCase()}
    limit 1
  `;
  const match = byEmail[0];
  if (!match) return null;
  if (match.user_id !== userId) {
    // `referrer_code` is unique, so clear it on the old row before copying.
    await sql.query(`update staff set referrer_code = null where user_id = $1`, [match.user_id]);
    await sql.query(
      `
      insert into staff (user_id, role, name, email, referrer_code)
      values ($1, $2, $3, $4, $5)
      on conflict (user_id) do update
        set role = excluded.role,
            name = coalesce(excluded.name, staff.name),
            email = coalesce(excluded.email, staff.email),
            referrer_code = coalesce(staff.referrer_code, excluded.referrer_code)
      `,
      [userId, match.role, match.name, match.email, match.referrer_code],
    );
    await sql.query(`update referrer_codes set admin_user_id = $1 where admin_user_id = $2`, [userId, match.user_id]);
    await sql.query(`update clients set referred_by = $1 where referred_by = $2`, [userId, match.user_id]);
    await sql.query(`delete from staff where user_id = $1`, [match.user_id]);
  }
  return match.role;
}

async function ensureTechnician(sql: Sql, user: UserRow) {
  if (!isTechnicianIdentity(user)) return;
  await sql.query(
    `
    insert into staff (user_id, role, name, email)
    values ($1, 'technician', $2, $3)
    on conflict (user_id) do update
      set role = 'technician', name = excluded.name, email = excluded.email
    `,
    [user.id, clean(user.name, "TwinkleTechnician"), clean(user.email, "")],
  );
}

async function attachReferrer(sql: Sql, user: UserRow, clientId: string) {
  const code = (user.pending_referrer_code ?? "").trim().toUpperCase();
  if (!code) return;
  const match = await sql<{ id: string; admin_user_id: string }>`
    select id, admin_user_id from referrer_codes where code = ${code}
  `;
  let referrerId = match[0]?.id ?? null;
  let adminId = match[0]?.admin_user_id ?? null;
  if (!referrerId) {
    const legacy = await sql<{ user_id: string }>`
      select user_id from staff where referrer_code = ${code}
    `;
    adminId = legacy[0]?.user_id ?? null;
    if (adminId) {
      referrerId = `legacy-${adminId}`;
      await sql.query(
        `
        insert into referrer_codes (id, admin_user_id, code)
        values ($1, $2, $3)
        on conflict (code) do nothing
        `,
        [referrerId, adminId, code],
      );
      const again = await sql<{ id: string }>`select id from referrer_codes where code = ${code}`;
      referrerId = again[0]?.id ?? referrerId;
    }
  }
  if (!referrerId && !adminId) return;
  await sql.query(
    `
    update clients
    set referrer_code_id = coalesce($2, referrer_code_id),
        referred_by = coalesce($3, referred_by)
    where id = $1
    `,
    [clientId, referrerId, adminId],
  );
}

async function ensureClient(sql: Sql, user: UserRow): Promise<string> {
  const existing = await sql<{ id: string }>`
    select id from clients where user_id = ${user.id}
  `;
  if (existing[0]) {
    await attachReferrer(sql, user, existing[0].id);
    const { ensureFinance } = await import("@/lib/finance.server");
    await ensureFinance(existing[0].id);
    return existing[0].id;
  }

  const id = crypto.randomUUID();
  const name = clean(user.name, "Client").slice(0, 40);
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const code = `NL-${1000 + Math.floor(Math.random() * 9000)}`;
    try {
      const rows = await sql.query<{ id: string }>(
        `
        insert into clients (id, code, name, status, cash, user_id, email)
        values ($1, $2, $3, 'active', $4, $5, $6)
        returning id
        `,
        [id, code, name, STARTING_CASH, user.id, clean(user.email, "")],
      );
      if (rows[0]) {
        await sql.query(
          `
          insert into wallets (client_id, kind, cash)
          values ($1, 'demo', $2), ($1, 'real', 0)
          on conflict (client_id, kind) do nothing
          `,
          [rows[0].id, STARTING_CASH],
        );
        await attachReferrer(sql, user, rows[0].id);
        const { ensureFinance } = await import("@/lib/finance.server");
        await ensureFinance(rows[0].id);
        return rows[0].id;
      }
    } catch (error) {
      const codeText = error && typeof error === "object" && "code" in error ? String(error.code) : "";
      const message = error instanceof Error ? error.message : "";
      if (codeText !== "23505" && !/unique/i.test(message)) throw error;
      const again = await sql<{ id: string }>`select id from clients where user_id = ${user.id}`;
      if (again[0]) {
        await attachReferrer(sql, user, again[0].id);
        const { ensureFinance } = await import("@/lib/finance.server");
        await ensureFinance(again[0].id);
        return again[0].id;
      }
    }
  }
  throw new Error("Could not open your account.");
}

export async function resolveAccess(userId: string): Promise<Viewer> {
  const sql = await getSql();
  const user = await applyOauthSignupDraft(sql, await readUser(sql, userId));
  const name = clean(user.name, "Account");
  const email = clean(user.email, "");
  await ensureTechnician(sql, user);

  const role = await findStaffRole(sql, userId, email);
  if (role === "technician" || role === "admin" || role === "support") {
    return { userId, name, email, role, clientId: null };
  }

  const clientId = await ensureClient(sql, user);
  return { userId, name, email, role: "client", clientId };
}

export async function claimStaff(userId: string): Promise<Viewer> {
  const sql = await getSql();
  const user = await readUser(sql, userId);
  await sql.query(
    `
    insert into staff (user_id, role, name, email)
    select $1, 'admin', $2, $3
    where not exists (select 1 from staff)
    `,
    [userId, clean(user.name, "Account"), clean(user.email, "")],
  );
  return resolveAccess(userId);
}

export function assertStaff(viewer: Viewer) {
  if (viewer.role === "client") throw new Error("Staff only.");
}

export function assertAdmin(viewer: Viewer) {
  if (viewer.role !== "admin" && viewer.role !== "technician") throw new Error("Admin only.");
}

export function assertTechnician(viewer: Viewer) {
  if (viewer.role !== "technician") throw new Error("Technician only.");
}

export async function listPeople(): Promise<Person[]> {
  const sql = await getSql();
  const rows = await sql<{
    id: string;
    name: string | null;
    email: string | null;
    role: Role | null;
    emailVerified: boolean | null;
  }>`
    select u.id, u.name, u.email, u."emailVerified", s.role
    from "user" u
    left join staff s on s.user_id = u.id
    order by u."createdAt", u.email
  `;
  return rows.map((row) => ({
    userId: row.id,
    name: clean(row.name, "Account"),
    email: clean(row.email, ""),
    role: row.role === "technician" || row.role === "admin" || row.role === "support" ? row.role : "client",
    emailVerified: Boolean(row.emailVerified),
  }));
}

export async function setPersonRole(actorId: string, userId: string, role: Role): Promise<Person[]> {
  const sql = await getSql();
  if (actorId === userId && role !== "technician") {
    throw new Error("TwinkleTechnician cannot change their own role.");
  }
  if (role === "client") {
    const admins = await sql<{ n: number | string }>`
      select count(*) as n from staff where role = 'admin' and user_id <> ${userId}
    `;
    const left = Number(admins[0]?.n ?? 0);
    const target = await sql<{ role: string }>`select role from staff where user_id = ${userId}`;
    if (target[0]?.role === "admin" && left < 1) {
      throw new Error("Keep at least one Admin.");
    }
    await sql`delete from staff where user_id = ${userId}`;
  } else {
    const user = await readUser(sql, userId);
    await sql.query(
      `
      insert into staff (user_id, role, name, email)
      values ($1, $2, $3, $4)
      on conflict (user_id) do update set role = excluded.role, name = excluded.name, email = excluded.email
      `,
      [userId, role, clean(user.name, "Account"), clean(user.email, "")],
    );
  }
  return listPeople();
}

export async function sendAdminVerifyCode(emailInput: string): Promise<{
  ok: boolean;
  message: string;
  email: string;
  mailed: boolean;
  previewCode: string | null;
}> {
  const { issueAdminVerifyCode } = await import("@/lib/admin-verify-code.server");
  const sent = await issueAdminVerifyCode(emailInput);
  return {
    ok: true,
    message: sent.mailed
      ? `Verification code sent to ${sent.email}. Enter that code to create the admin.`
      : `Verification code ready for ${sent.email}. Enter that code to create the admin.`,
    ...sent,
  };
}

/** Create a new Admin account with a unique referrer code. Technician only. */
export async function createAdminAccount(input: {
  email: string;
  name: string;
  password: string;
  referrerCode: string;
  verificationCode: string;
}): Promise<{ ok: boolean; message: string; email: string; emailVerified: boolean }> {
  const sql = await getSql();
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();
  const code = input.referrerCode.trim().toUpperCase();
  if (!email || !name || code.length < 4) throw new Error("Email, name, and referrer code (4+ chars) are required.");

  const existing = await sql<{ id: string }>`select id from "user" where email = ${email}`;
  if (existing[0]) throw new Error("That email is already registered.");

  const codeTaken = await sql<{ code: string }>`
    select referrer_code as code from staff where referrer_code = ${code}
    union
    select code from referrer_codes where code = ${code}
  `;
  if (codeTaken[0]) throw new Error("That referrer code is already in use.");

  const { consumeAdminVerifyCode } = await import("@/lib/admin-verify-code.server");
  await consumeAdminVerifyCode(email, input.verificationCode);

  const userId = crypto.randomUUID();
  const passwordHash = await hashPassword(input.password);
  await sql.query(
    `
    insert into "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
    values ($1, $2, $3, true, now(), now())
    `,
    [userId, name, email],
  );
  await sql.query(
    `
    insert into "account" (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
    values ($1, $2, 'credential', $2, $3, now(), now())
    `,
    [crypto.randomUUID(), userId, passwordHash],
  );

  await sql.query(
    `
    insert into staff (user_id, role, name, email, referrer_code)
    values ($1, 'admin', $2, $3, $4)
    `,
    [userId, name, email, code],
  );
  await sql.query(
    `
    insert into referrer_codes (id, admin_user_id, code)
    values ($1, $2, $3)
    `,
    [crypto.randomUUID(), userId, code],
  );

  return {
    ok: true,
    message: `Admin ${name} created with referrer code ${code}. ${email} is verified and can sign in.`,
    email,
    emailVerified: true,
  };
}

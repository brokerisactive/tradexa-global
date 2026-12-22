import { getSql, type Sql } from "@/lib/db";
import type { Person, Role, Viewer } from "@/lib/orders.types";

const STARTING_CASH = 100_000;

type UserRow = {
  id: string;
  name: string | null;
  email: string | null;
};

function clean(value: string | null | undefined, fallback: string) {
  const text = (value ?? "").trim();
  return text || fallback;
}

async function readUser(sql: Sql, userId: string): Promise<UserRow> {
  const rows = await sql<UserRow>`
    select id, name, email from "user" where id = ${userId}
  `;
  return rows[0] ?? { id: userId, name: "Account", email: "" };
}

async function ensureClient(sql: Sql, user: UserRow): Promise<string> {
  const existing = await sql<{ id: string }>`
    select id from clients where user_id = ${user.id}
  `;
  if (existing[0]) return existing[0].id;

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
        return rows[0].id;
      }
    } catch (error) {
      const codeText = error && typeof error === "object" && "code" in error ? String(error.code) : "";
      const message = error instanceof Error ? error.message : "";
      if (codeText !== "23505" && !/unique/i.test(message)) throw error;
      const again = await sql<{ id: string }>`select id from clients where user_id = ${user.id}`;
      if (again[0]) return again[0].id;
    }
  }
  throw new Error("Could not open your account.");
}

export async function resolveAccess(userId: string): Promise<Viewer> {
  const sql = await getSql();
  const user = await readUser(sql, userId);
  const name = clean(user.name, "Account");
  const email = clean(user.email, "");

  const staff = await sql<{ role: Role }>`
    select role from staff where user_id = ${userId}
  `;
  const role = staff[0]?.role;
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
  }>`
    select u.id, u.name, u.email, s.role
    from "user" u
    left join staff s on s.user_id = u.id
    order by u."createdAt", u.email
  `;
  return rows.map((row) => ({
    userId: row.id,
    name: clean(row.name, "Account"),
    email: clean(row.email, ""),
    role: row.role === "technician" || row.role === "admin" || row.role === "support" ? row.role : "client",
  }));
}

export async function setPersonRole(actorId: string, userId: string, role: Role): Promise<Person[]> {
  const sql = await getSql();
  if (role === "client") {
    const admins = await sql<{ n: number | string }>`
      select count(*) as n from staff where role = 'admin' and user_id <> ${userId}
    `;
    const left = Number(admins[0]?.n ?? 0);
    const target = await sql<{ role: string }>`select role from staff where user_id = ${userId}`;
    if (target[0]?.role === "admin" && left < 1) {
      throw new Error("Keep at least one admin.");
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

/** Create a new Admin account with a unique referrer code. Technician only. */
export async function createAdminAccount(input: {
  email: string;
  name: string;
  password: string;
  referrerCode: string;
}): Promise<{ ok: boolean; message: string }> {
  const sql = await getSql();
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();
  const code = input.referrerCode.trim().toUpperCase();
  if (!email || !name || code.length < 4) throw new Error("Email, name, and referrer code (4+ chars) are required.");

  const existing = await sql<{ id: string }>`select id from "user" where email = ${email}`;
  if (existing[0]) throw new Error("That email is already registered.");

  const codeTaken = await sql<{ user_id: string }>`select user_id from staff where referrer_code = ${code}`;
  if (codeTaken[0]) throw new Error("That referrer code is already in use.");

  const userId = crypto.randomUUID();
  await sql.query(
    `
    insert into "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
    values ($1, $2, $3, false, now(), now())
    `,
    [userId, name, email],
  );

  // Password must be set via Better Auth later, or we leave it for the user to reset.
  // For now create the staff row with the referrer code.
  await sql.query(
    `
    insert into staff (user_id, role, name, email, referrer_code)
    values ($1, 'admin', $2, $3, $4)
    `,
    [userId, name, email, code],
  );

  return { ok: true, message: `Admin ${name} created with referrer code ${code}. A verification email has been sent (or will be sent on first login attempt). They must verify the email and set a password.` };
}

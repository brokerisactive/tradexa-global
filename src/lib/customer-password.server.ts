import { hashPassword, verifyPassword } from "better-auth/crypto";
import type { Sql } from "./db.ts";
import type { Viewer } from "./orders.types.ts";
import {
  assertPasswordConfirmation,
  assertPasswordStrength,
  assertTechnicianPasswordAccess,
  isStaffRole,
  MustChangePasswordError,
  PASSWORD_ACTION_LIMIT,
  PASSWORD_ACTION_WINDOW_MS,
  type CustomerPasswordStatus,
  type PasswordAuditEntry,
} from "./customer-password.ts";
import { deliverPasswordChangedNotice } from "./auth/password-mail.server.ts";

async function resolveSql(sql?: Sql): Promise<Sql> {
  if (sql) return sql;
  const { getSql } = await import("./db.ts");
  return getSql();
}

type CustomerAccount = {
  clientId: string;
  userId: string;
  email: string;
  name: string;
};

function stamp(value: Date | string | null | undefined): string | null {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString();
  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : String(value);
}

function asBool(value: unknown): boolean {
  return value === true || value === "t" || value === "true" || value === 1 || value === "1";
}

async function loadCustomerAccount(sql: Sql, clientId: string): Promise<CustomerAccount> {
  const rows = await sql<{
    client_id: string;
    user_id: string | null;
    email: string | null;
    name: string | null;
    staff_role: string | null;
  }>`
    select c.id as client_id, c.user_id, coalesce(c.email, u.email) as email, coalesce(u.name, c.name) as name,
           s.role as staff_role
    from clients c
    left join "user" u on u.id = c.user_id
    left join staff s on s.user_id = c.user_id
    where c.id = ${clientId}
  `;
  const row = rows[0];
  if (!row?.user_id) throw new Error("Unknown Client.");
  if (isStaffRole(row.staff_role)) throw new Error("Passwords can only be managed for Clients.");
  return {
    clientId: row.client_id,
    userId: row.user_id,
    email: (row.email ?? "").trim(),
    name: (row.name ?? "Client").trim() || "Client",
  };
}

async function loginMethods(sql: Sql, userId: string) {
  const rows = await sql<{ providerId: string; password: string | null }>`
    select "providerId", password from "account" where "userId" = ${userId}
  `;
  return {
    hasPassword: rows.some((row) => row.providerId === "credential" && Boolean(row.password)),
    hasGoogle: rows.some((row) => row.providerId === "google"),
  };
}

async function recentActionCount(sql: Sql, actorUserId: string): Promise<number> {
  const since = new Date(Date.now() - PASSWORD_ACTION_WINDOW_MS).toISOString();
  const rows = await sql<{ n: number | string }>`
    select count(*) as n
    from password_audit_log
    where actor_user_id = ${actorUserId}
      and created_at >= ${since}
  `;
  return Number(rows[0]?.n ?? 0);
}

async function assertRateLimit(sql: Sql, actorUserId: string) {
  if ((await recentActionCount(sql, actorUserId)) >= PASSWORD_ACTION_LIMIT) {
    throw new Error("Too many password actions. Wait a few minutes and try again.");
  }
}

async function writeAudit(
  sql: Sql,
  input: {
    actorUserId: string;
    actorName: string;
    customerUserId: string;
    clientId: string;
    action: string;
  },
) {
  await sql.query(
    `
    insert into password_audit_log (id, actor_user_id, actor_name, customer_user_id, client_id, action)
    values ($1, $2, $3, $4, $5, $6)
    `,
    [crypto.randomUUID(), input.actorUserId, input.actorName, input.customerUserId, input.clientId, input.action],
  );
}

export async function listPasswordHistory(sql: Sql, customerUserId: string, limit = 8): Promise<PasswordAuditEntry[]> {
  const rows = await sql<{
    id: string;
    actor_name: string | null;
    action: string;
    created_at: Date | string;
  }>`
    select id, actor_name, action, created_at
    from password_audit_log
    where customer_user_id = ${customerUserId}
    order by created_at desc
    limit ${limit}
  `;
  return rows.map((row) => ({
    id: row.id,
    actorName: row.actor_name?.trim() === "Customer" ? "Client" : row.actor_name?.trim() || "Support",
    action: row.action,
    createdAt: stamp(row.created_at) ?? "",
  }));
}

export async function readMustChangePassword(sql: Sql, userId: string): Promise<boolean> {
  const rows = await sql<{ must_change_password: boolean | string | null }>`
    select must_change_password from "user" where id = ${userId}
  `;
  return asBool(rows[0]?.must_change_password);
}

export async function assertCustomerPasswordChangeComplete(userId: string): Promise<void> {
  const sql = await resolveSql();
  if (await readMustChangePassword(sql, userId)) throw new MustChangePasswordError();
}

export async function getCustomerPasswordStatus(
  viewer: Viewer,
  clientId: string,
  sql?: Sql,
): Promise<CustomerPasswordStatus> {
  assertTechnicianPasswordAccess(viewer);
  const db = await resolveSql(sql);
  const customer = await loadCustomerAccount(db, clientId);
  const methods = await loginMethods(db, customer.userId);
  const flags = await db<{
    must_change_password: boolean | string | null;
    password_changed_by_staff_at: Date | string | null;
  }>`
    select must_change_password, password_changed_by_staff_at
    from "user" where id = ${customer.userId}
  `;
  return {
    clientId: customer.clientId,
    email: customer.email,
    hasPassword: methods.hasPassword,
    hasGoogle: methods.hasGoogle,
    lastChangedByStaffAt: stamp(flags[0]?.password_changed_by_staff_at),
    mustChangePassword: asBool(flags[0]?.must_change_password),
    history: await listPasswordHistory(db, customer.userId),
  };
}

export async function setCustomerPassword(
  viewer: Viewer,
  input: {
    clientId: string;
    password: string;
    confirmPassword: string;
    requireChangeAtNextLogin: boolean;
    revokeSessions: boolean;
  },
  sql?: Sql,
): Promise<CustomerPasswordStatus> {
  assertTechnicianPasswordAccess(viewer);
  assertPasswordStrength(input.password);
  assertPasswordConfirmation(input.password, input.confirmPassword);

  const db = await resolveSql(sql);
  await assertRateLimit(db, viewer.userId);
  const customer = await loadCustomerAccount(db, input.clientId);
  if (!customer.email) throw new Error("This Client has no email address.");

  const passwordHash = await hashPassword(input.password);
  const existing = await db<{ id: string }>`
    select id from "account"
    where "userId" = ${customer.userId} and "providerId" = 'credential'
    limit 1
  `;
  if (existing[0]) {
    await db.query(
      `
      update "account"
      set password = $2, "updatedAt" = now()
      where id = $1
      `,
      [existing[0].id, passwordHash],
    );
  } else {
    await db.query(
      `
      insert into "account" (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
      values ($1, $2, 'credential', $2, $3, now(), now())
      `,
      [crypto.randomUUID(), customer.userId, passwordHash],
    );
  }

  await db.query(
    `
    update "user"
    set must_change_password = $2,
        password_changed_by_staff_at = now(),
        "updatedAt" = now()
    where id = $1
    `,
    [customer.userId, input.requireChangeAtNextLogin],
  );

  if (input.revokeSessions) {
    await db.query(`delete from "session" where "userId" = $1`, [customer.userId]);
  }

  await writeAudit(db, {
    actorUserId: viewer.userId,
    actorName: viewer.name,
    customerUserId: customer.userId,
    clientId: customer.clientId,
    action: "set_password",
  });

  try {
    await deliverPasswordChangedNotice(customer.email);
  } catch (error) {
    console.error("[tradexa] password change notice failed:", error);
  }

  return getCustomerPasswordStatus(viewer, input.clientId, db);
}

export async function sendCustomerPasswordReset(
  viewer: Viewer,
  clientId: string,
  sql?: Sql,
): Promise<CustomerPasswordStatus> {
  assertTechnicianPasswordAccess(viewer);
  const db = await resolveSql(sql);
  await assertRateLimit(db, viewer.userId);
  const customer = await loadCustomerAccount(db, clientId);
  if (!customer.email) throw new Error("This Client has no email address.");

  const { auth } = await import("@/lib/auth/server");
  const { getRequest } = await import("@tanstack/react-start/server");
  const request = getRequest();
  await auth.api.requestPasswordReset({
    body: { email: customer.email, redirectTo: "/reset-password" },
    headers: request?.headers,
  });

  await writeAudit(db, {
    actorUserId: viewer.userId,
    actorName: viewer.name,
    customerUserId: customer.userId,
    clientId: customer.clientId,
    action: "send_reset_email",
  });

  return getCustomerPasswordStatus(viewer, clientId, db);
}

export async function completeRequiredPasswordChange(
  userId: string,
  input: { password: string; confirmPassword: string },
  sql?: Sql,
): Promise<{ ok: true }> {
  assertPasswordStrength(input.password);
  assertPasswordConfirmation(input.password, input.confirmPassword);
  const db = await resolveSql(sql);
  if (!(await readMustChangePassword(db, userId))) {
    throw new Error("A password change is not required.");
  }

  const staff = await db<{ role: string }>`select role from staff where user_id = ${userId}`;
  if (isStaffRole(staff[0]?.role)) throw new Error("Staff accounts do not use this password change.");

  const passwordHash = await hashPassword(input.password);
  const existing = await db<{ id: string }>`
    select id from "account"
    where "userId" = ${userId} and "providerId" = 'credential'
    limit 1
  `;
  if (existing[0]) {
    await db.query(
      `
      update "account"
      set password = $2, "updatedAt" = now()
      where id = $1
      `,
      [existing[0].id, passwordHash],
    );
  } else {
    await db.query(
      `
      insert into "account" (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
      values ($1, $2, 'credential', $2, $3, now(), now())
      `,
      [crypto.randomUUID(), userId, passwordHash],
    );
  }

  await db.query(
    `
    update "user"
    set must_change_password = false, "updatedAt" = now()
    where id = $1
    `,
    [userId],
  );
  const client = await db<{ id: string }>`select id from clients where user_id = ${userId} limit 1`;
  await writeAudit(db, {
    actorUserId: userId,
    actorName: "Client",
    customerUserId: userId,
    clientId: client[0]?.id ?? "",
    action: "customer_changed_password",
  });
  return { ok: true };
}

export async function clearMustChangePassword(userId: string, sql?: Sql): Promise<void> {
  const db = await resolveSql(sql);
  await db.query(
    `
    update "user"
    set must_change_password = false, "updatedAt" = now()
    where id = $1
    `,
    [userId],
  );
}

/** Used by tests to confirm a stored hash still works with Better Auth login. */
export async function credentialPasswordMatches(sql: Sql, userId: string, password: string): Promise<boolean> {
  const rows = await sql<{ password: string | null }>`
    select password from "account"
    where "userId" = ${userId} and "providerId" = 'credential'
    limit 1
  `;
  const hash = rows[0]?.password;
  if (!hash) return false;
  return verifyPassword({ hash, password });
}

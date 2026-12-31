import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import type { Sql } from "./db.ts";
import type { Viewer } from "./orders.types.ts";
import {
  assertTechnicianPasswordAccess,
  ForbiddenPasswordError,
  generateStrongPassword,
  passwordStrengthError,
} from "./customer-password.ts";
import {
  completeRequiredPasswordChange,
  credentialPasswordMatches,
  getCustomerPasswordStatus,
  readMustChangePassword,
  setCustomerPassword,
} from "./customer-password.server.ts";

function viewer(role: Viewer["role"], userId = "actor"): Viewer {
  return { userId, name: "Actor", email: "actor@example.com", role, clientId: null };
}

function toSql(pg: PGlite): Sql {
  const sql = (async <T = Record<string, unknown>>(strings: TemplateStringsArray, ...values: unknown[]): Promise<T[]> => {
    let text = strings[0] ?? "";
    for (let i = 0; i < values.length; i += 1) text += `$${i + 1}${strings[i + 1] ?? ""}`;
    const result = await pg.query<T>(text, values);
    return result.rows;
  }) as unknown as Sql;
  sql.query = async <T = Record<string, unknown>>(text: string, params: unknown[] = []) => {
    const result = await pg.query<T>(text, params);
    return result.rows;
  };
  return sql;
}

async function openTestDb() {
  const pg = new PGlite();
  await pg.waitReady;
  const dir = join(dirname(fileURLToPath(import.meta.url)), "../../migrations");
  const files = (await readdir(dir)).filter((name) => name.endsWith(".sql")).sort();
  for (const name of files) {
    await pg.exec(await readFile(join(dir, name), "utf8"));
  }
  return { pg, sql: toSql(pg) };
}

async function seedCustomer(
  sql: Sql,
  input: { userId: string; clientId: string; email: string; password?: string; google?: boolean },
) {
  await sql.query(
    `
    insert into "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
    values ($1, $2, $3, true, now(), now())
    `,
    [input.userId, "Test Customer", input.email],
  );
  if (input.password) {
    const hash = await hashPassword(input.password);
    await sql.query(
      `
      insert into "account" (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
      values ($1, $2, 'credential', $2, $3, now(), now())
      `,
      [`cred-${input.userId}`, input.userId, hash],
    );
  }
  if (input.google) {
    await sql.query(
      `
      insert into "account" (id, "accountId", "providerId", "userId", "createdAt", "updatedAt")
      values ($1, $2, 'google', $3, now(), now())
      `,
      [`google-${input.userId}`, `gid-${input.userId}`, input.userId],
    );
  }
  await sql.query(
    `
    insert into clients (id, code, name, status, cash, user_id, email)
    values ($1, $2, $3, 'active', 0, $4, $5)
    `,
    [input.clientId, input.clientId.slice(0, 8).toUpperCase(), "Test Customer", input.userId, input.email],
  );
}

describe("technician password access", () => {
  it("allows only the technician role", () => {
    assert.doesNotThrow(() => assertTechnicianPasswordAccess(viewer("technician")));
  });

  it("rejects admins and customers with 403", () => {
    for (const role of ["admin", "client", "support"] as const) {
      try {
        assertTechnicianPasswordAccess(viewer(role));
        assert.fail(`expected ${role} to be rejected`);
      } catch (error) {
        assert.ok(error instanceof ForbiddenPasswordError);
        assert.equal(error.status, 403);
      }
    }
  });

  it("uses the same password strength rule as registration", () => {
    assert.equal(passwordStrengthError("short"), "Password must be at least 8 characters.");
    assert.equal(passwordStrengthError("longenough"), null);
    const generated = generateStrongPassword();
    assert.ok(generated.length >= 12);
    assert.equal(passwordStrengthError(generated), null);
  });
});

describe("customer password management", () => {
  it("hashes a new password so Better Auth login verification succeeds", async () => {
    const { pg, sql } = await openTestDb();
    try {
      await seedCustomer(sql, {
        userId: "cust-hash",
        clientId: "clienthash",
        email: "hash@example.com",
        password: "old-password",
      });
      await setCustomerPassword(
        viewer("technician", "tech-1"),
        {
          clientId: "clienthash",
          password: "new-password",
          confirmPassword: "new-password",
          requireChangeAtNextLogin: false,
          revokeSessions: false,
        },
        sql,
      );
      assert.equal(await credentialPasswordMatches(sql, "cust-hash", "new-password"), true);
      assert.equal(await credentialPasswordMatches(sql, "cust-hash", "old-password"), false);
      const hash = (await sql<{ password: string }>`
        select password from "account" where "userId" = ${"cust-hash"} and "providerId" = 'credential'
      `)[0]?.password;
      assert.equal(await verifyPassword({ hash, password: "new-password" }), true);
    } finally {
      await pg.close();
    }
  });

  it("revokes the customer's sessions when asked", async () => {
    const { pg, sql } = await openTestDb();
    try {
      await seedCustomer(sql, {
        userId: "cust-session",
        clientId: "clientsess",
        email: "session@example.com",
        password: "old-password",
      });
      await sql.query(
        `
        insert into "session" (id, "expiresAt", token, "createdAt", "updatedAt", "userId")
        values ($1, now() + interval '1 day', $2, now(), now(), $3),
               ($4, now() + interval '1 day', $5, now(), now(), $3)
        `,
        ["sess-1", "token-1", "cust-session", "sess-2", "token-2"],
      );
      await setCustomerPassword(
        viewer("technician", "tech-1"),
        {
          clientId: "clientsess",
          password: "new-password",
          confirmPassword: "new-password",
          requireChangeAtNextLogin: true,
          revokeSessions: true,
        },
        sql,
      );
      const left = await sql<{ n: number | string }>`select count(*) as n from "session" where "userId" = ${"cust-session"}`;
      assert.equal(Number(left[0]?.n ?? 0), 0);
    } finally {
      await pg.close();
    }
  });

  it("forces a password change at next login and accepts the customer's new password", async () => {
    const { pg, sql } = await openTestDb();
    try {
      await seedCustomer(sql, {
        userId: "cust-must",
        clientId: "clientmust",
        email: "must@example.com",
        password: "old-password",
      });
      await setCustomerPassword(
        viewer("technician", "tech-1"),
        {
          clientId: "clientmust",
          password: "temp-password",
          confirmPassword: "temp-password",
          requireChangeAtNextLogin: true,
          revokeSessions: true,
        },
        sql,
      );
      assert.equal(await readMustChangePassword(sql, "cust-must"), true);
      await completeRequiredPasswordChange(
        "cust-must",
        { password: "chosen-password", confirmPassword: "chosen-password" },
        sql,
      );
      assert.equal(await readMustChangePassword(sql, "cust-must"), false);
      assert.equal(await credentialPasswordMatches(sql, "cust-must", "chosen-password"), true);
      assert.equal(await credentialPasswordMatches(sql, "cust-must", "temp-password"), false);
    } finally {
      await pg.close();
    }
  });

  it("creates a credential account for a Google-only customer", async () => {
    const { pg, sql } = await openTestDb();
    try {
      await seedCustomer(sql, {
        userId: "cust-google",
        clientId: "clientgoog",
        email: "google@example.com",
        google: true,
      });
      const before = await getCustomerPasswordStatus(viewer("technician", "tech-1"), "clientgoog", sql);
      assert.equal(before.hasPassword, false);
      assert.equal(before.hasGoogle, true);
      await setCustomerPassword(
        viewer("technician", "tech-1"),
        {
          clientId: "clientgoog",
          password: "google-password",
          confirmPassword: "google-password",
          requireChangeAtNextLogin: true,
          revokeSessions: true,
        },
        sql,
      );
      const after = await getCustomerPasswordStatus(viewer("technician", "tech-1"), "clientgoog", sql);
      assert.equal(after.hasPassword, true);
      assert.equal(after.hasGoogle, true);
      assert.equal(await credentialPasswordMatches(sql, "cust-google", "google-password"), true);
    } finally {
      await pg.close();
    }
  });

  it("refuses password changes from an admin viewer", async () => {
    const { pg, sql } = await openTestDb();
    try {
      await seedCustomer(sql, {
        userId: "cust-admin",
        clientId: "clientadmn",
        email: "adminblock@example.com",
        password: "old-password",
      });
      await assert.rejects(
        () =>
          setCustomerPassword(
            viewer("admin", "admin-1"),
            {
              clientId: "clientadmn",
              password: "new-password",
              confirmPassword: "new-password",
              requireChangeAtNextLogin: true,
              revokeSessions: true,
            },
            sql,
          ),
        (error: unknown) => error instanceof ForbiddenPasswordError && error.status === 403,
      );
    } finally {
      await pg.close();
    }
  });
});

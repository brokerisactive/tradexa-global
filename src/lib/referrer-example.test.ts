import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import type { Sql } from "./db.ts";
import type { Viewer } from "./orders.types.ts";
import { publicReferrerExample, referrerExampleHint } from "./referrer-example.ts";
import {
  readPublicReferrerExample,
  readReferrerExampleSetting,
  saveReferrerExampleSetting,
} from "./referrer-example.server.ts";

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

async function seedAdmin(sql: Sql, userId: string, name: string, code: string, codeId: string) {
  await sql.query(`insert into staff (user_id, role, name, email, referrer_code) values ($1,'admin',$2,$3,$4)`, [
    userId,
    name,
    `${userId}@example.com`,
    code,
  ]);
  await sql.query(`insert into referrer_codes (id, admin_user_id, code) values ($1,$2,$3)`, [codeId, userId, code]);
}

describe("referrer code example hint", () => {
  it("formats a muted example and hides None", () => {
    assert.equal(referrerExampleHint("rszr89"), "Example: RSZR89");
    assert.equal(referrerExampleHint(""), null);
    assert.equal(referrerExampleHint(null), null);
    assert.equal(publicReferrerExample(" rszr-89 "), "RSZR89");
  });

  it("defaults to None and only TwinkleTechnician can change it", async () => {
    const { sql } = await openTestDb();
    await seedAdmin(sql, "admin-1", "Ada Admin", "RSZR89", "rc-1");
    await seedAdmin(sql, "admin-2", "Ben Admin", "BEN222", "rc-2");

    assert.equal(await readPublicReferrerExample(sql), null);
    await assert.rejects(() => saveReferrerExampleSetting(viewer("admin"), "rc-1", sql), /Technician only/);
    await assert.rejects(() => readReferrerExampleSetting(viewer("client"), sql), /Technician only/);

    const saved = await saveReferrerExampleSetting(viewer("technician"), "rc-1", sql);
    assert.equal(saved.example, "RSZR89");
    assert.equal(await readPublicReferrerExample(sql), "RSZR89");
    assert.deepEqual(
      saved.options.map((option) => `${option.adminName}:${option.code}`),
      ["Ada Admin:RSZR89", "Ben Admin:BEN222"],
    );

    const cleared = await saveReferrerExampleSetting(viewer("technician"), null, sql);
    assert.equal(cleared.selectedId, null);
    assert.equal(await readPublicReferrerExample(sql), null);
  });

  it("follows an updated code and falls back to None when the code is removed", async () => {
    const { sql } = await openTestDb();
    await seedAdmin(sql, "admin-1", "Ada Admin", "RSZR89", "rc-1");
    await saveReferrerExampleSetting(viewer("technician"), "rc-1", sql);

    await sql.query(`update referrer_codes set code = $2 where id = $1`, ["rc-1", "NEWCODE"]);
    assert.equal(await readPublicReferrerExample(sql), "NEWCODE");

    await sql.query(`delete from referrer_codes where id = $1`, ["rc-1"]);
    assert.equal(await readPublicReferrerExample(sql), null);
    const settings = await readReferrerExampleSetting(viewer("technician"), sql);
    assert.equal(settings.selectedId, null);
    assert.equal(settings.example, null);
  });

  it("keeps registration independent of the example setting", async () => {
    const card = await readFile(new URL("../components/login-card.tsx", import.meta.url), "utf8");
    const functions = await readFile(new URL("./referrer-example.functions.ts", import.meta.url), "utf8");
    const settings = await readFile(new URL("../components/admin-pages.tsx", import.meta.url), "utf8");
    assert.match(card, /referrerExampleHint/);
    assert.match(card, /Please enter a valid referrer code\./);
    assert.match(card, /checkReferrerCode/);
    assert.match(functions, /getReferrerCodeExample/);
    assert.match(functions, /example: await readPublicReferrerExample/);
    assert.match(settings, /Referrer code example/);
    assert.match(settings, /None/);
  });
});

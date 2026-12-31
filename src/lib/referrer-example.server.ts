import type { Sql } from "./db.ts";
import type { Viewer } from "./orders.types.ts";
import { normalizeReferrerCode } from "./referrer-code.ts";
import {
  publicReferrerExample,
  REFERRER_EXAMPLE_SETTING_KEY,
  type ReferrerExampleOption,
} from "./referrer-example.ts";

function assertTechnicianRole(viewer: Viewer) {
  if (viewer.role !== "technician") throw new Error("Technician only.");
}

async function ensureExampleRow(sql: Sql) {
  await sql`
    insert into app_settings (key, value)
    values (${REFERRER_EXAMPLE_SETTING_KEY}, null)
    on conflict (key) do nothing
  `;
}

async function backfillLegacyAdminCodes(sql: Sql) {
  await sql.query(
    `
    insert into referrer_codes (id, admin_user_id, code)
    select 'legacy-' || s.user_id, s.user_id, s.referrer_code
    from staff s
    where s.role = 'admin'
      and s.referrer_code is not null
      and not exists (
        select 1 from referrer_codes rc where upper(rc.code) = upper(s.referrer_code)
      )
    on conflict (id) do nothing
    `,
  );
}

export async function listReferrerExampleOptions(sql: Sql): Promise<ReferrerExampleOption[]> {
  const db = sql;
  await backfillLegacyAdminCodes(db);
  const rows = await db<{ id: string; code: string; admin_name: string | null; email: string | null }>`
    select rc.id, rc.code, s.name as admin_name, s.email
    from referrer_codes rc
    join staff s on s.user_id = rc.admin_user_id
    where s.role = 'admin'
    order by s.name, rc.code
  `;
  return rows.map((row) => ({
    id: row.id,
    adminName: (row.admin_name ?? "").trim() || (row.email ?? "").trim() || "Admin",
    code: normalizeReferrerCode(row.code),
  }));
}

/** Public read: only the example code string, or null when None / stale. */
export async function readPublicReferrerExample(sql: Sql): Promise<string | null> {
  const db = sql;
  await ensureExampleRow(db);
  const rows = await db<{ code: string | null }>`
    select rc.code
    from app_settings s
    join referrer_codes rc on rc.id = s.value
    join staff st on st.user_id = rc.admin_user_id and st.role = 'admin'
    where s.key = ${REFERRER_EXAMPLE_SETTING_KEY}
    limit 1
  `;
  return publicReferrerExample(rows[0]?.code);
}

export async function readReferrerExampleSetting(viewer: Viewer, sql: Sql) {
  assertTechnicianRole(viewer);
  const db = sql;
  await ensureExampleRow(db);
  const options = await listReferrerExampleOptions(db);
  const stored = await db<{ value: string | null }>`
    select value from app_settings where key = ${REFERRER_EXAMPLE_SETTING_KEY} limit 1
  `;
  const selectedId = stored[0]?.value ?? null;
  const selected = options.find((option) => option.id === selectedId) ?? null;
  if (selectedId && !selected) {
    await db`
      update app_settings
      set value = null, updated_at = now()
      where key = ${REFERRER_EXAMPLE_SETTING_KEY}
    `;
  }
  return {
    selectedId: selected?.id ?? null,
    example: selected?.code ?? null,
    options,
  };
}

export async function saveReferrerExampleSetting(viewer: Viewer, referrerCodeId: string | null, sql: Sql) {
  assertTechnicianRole(viewer);
  const db = sql;
  await ensureExampleRow(db);
  const nextId = (referrerCodeId ?? "").trim() || null;
  if (nextId) {
    const options = await listReferrerExampleOptions(db);
    if (!options.some((option) => option.id === nextId)) {
      throw new Error("Choose an existing Admin referrer code, or None.");
    }
  }
  await db`
    insert into app_settings (key, value, updated_at)
    values (${REFERRER_EXAMPLE_SETTING_KEY}, ${nextId}, now())
    on conflict (key) do update
      set value = excluded.value, updated_at = now()
  `;
  return readReferrerExampleSetting(viewer, db);
}

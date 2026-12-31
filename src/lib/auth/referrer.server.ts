import { getSql } from "@/lib/db";
import { assertAlphanumericReferrerCode } from "@/lib/referrer-code";

/** Confirm a customer-entered referrer code belongs to an Admin. */
export async function assertReferrerCode(codeInput: string) {
  const code = assertAlphanumericReferrerCode(codeInput);
  const sql = await getSql();
  const catalog = await sql<{ n: number | string }>`
    select (
      (select count(*) from referrer_codes) +
      (select count(*) from staff where referrer_code is not null)
    ) as n
  `;
  if (Number(catalog[0]?.n ?? 0) === 0) return { ok: true as const, code };
  const rows = await sql<{ code: string }>`
    select rc.code
    from referrer_codes rc
    join staff s on s.user_id = rc.admin_user_id
    where upper(rc.code) = ${code} and s.role = 'admin'
    union
    select s.referrer_code as code
    from staff s
    where upper(s.referrer_code) = ${code} and s.role = 'admin'
    limit 1
  `;
  if (!rows[0]) throw new Error("Enter a valid referrer code.");
  return { ok: true as const, code: String(rows[0].code).toUpperCase() };
}

import { createServerFn } from "@tanstack/react-start";
import { getSql } from "@/lib/db";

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
    code: String(data?.code ?? "").trim().toUpperCase(),
  }))
  .handler(async ({ data }) => {
    if (data.code.length < 4) throw new Error("Enter a valid referrer code.");
    const sql = await getSql();
    const catalog = await sql<{ n: number | string }>`
      select (
        (select count(*) from referrer_codes) +
        (select count(*) from staff where referrer_code is not null)
      ) as n
    `;
    if (Number(catalog[0]?.n ?? 0) === 0) return { ok: true, code: data.code };
    const rows = await sql<{ code: string }>`
      select rc.code
      from referrer_codes rc
      join staff s on s.user_id = rc.admin_user_id
      where rc.code = ${data.code} and s.role = 'admin'
      union
      select s.referrer_code as code
      from staff s
      where s.referrer_code = ${data.code} and s.role = 'admin'
      limit 1
    `;
    if (!rows[0]) throw new Error("Enter a valid Admin referrer code.");
    return { ok: true, code: data.code };
  });

export const saveSignupReferrer = createServerFn({ method: "POST" })
  .validator((data: { email: string; code: string }) => ({
    email: String(data?.email ?? "").trim().toLowerCase(),
    code: String(data?.code ?? "").trim().toUpperCase(),
  }))
  .handler(async ({ data }) => {
    if (!data.email || data.code.length < 4) throw new Error("Referrer code is required.");
    const sql = await getSql();
    await sql`
      update "user"
      set pending_referrer_code = ${data.code}
      where lower(email) = ${data.email}
    `;
    return { ok: true };
  });

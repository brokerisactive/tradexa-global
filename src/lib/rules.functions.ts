import { createServerFn } from "@tanstack/react-start";
import { assertAdmin, assertTechnician, resolveAccess } from "@/lib/access.server";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql } from "@/lib/db";
import type { RuleDirection, WalletKind } from "@/lib/orders.types";

export const listReferrerCodes = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const viewer = await resolveAccess(context.userId);
    const sql = await getSql();
    if (viewer.role === "technician") {
      return sql`select id, admin_user_id, code, wallet_address, wallet_type, created_at from referrer_codes order by created_at desc`;
    }
    if (viewer.role === "admin") {
      return sql`select id, admin_user_id, code, wallet_address, wallet_type, created_at from referrer_codes where admin_user_id = ${viewer.userId} order by created_at desc`;
    }
    return [];
  });

export const createReferrerCode = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { adminUserId: string; code: string; walletAddress?: string; walletType?: string }) => {
    const code = String(data?.code ?? "").trim().toUpperCase();
    if (code.length < 4) throw new Error("Code must be at least 4 characters.");
    return {
      adminUserId: String(data.adminUserId ?? "").trim(),
      code,
      walletAddress: String(data.walletAddress ?? "").trim() || null,
      walletType: String(data.walletType ?? "").trim() || null,
    };
  })
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    assertTechnician(viewer);
    const sql = await getSql();
    const id = crypto.randomUUID();
    await sql.query(
      `insert into referrer_codes (id, admin_user_id, code, wallet_address, wallet_type) values ($1, $2, $3, $4, $5)`,
      [id, data.adminUserId, data.code, data.walletAddress, data.walletType],
    );
    return { ok: true, id, code: data.code };
  });

export const updateReferrerCode = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { id: string; walletAddress?: string; walletType?: string }) => ({
    id: String(data.id ?? "").trim(),
    walletAddress: String(data.walletAddress ?? "").trim() || null,
    walletType: String(data.walletType ?? "").trim() || null,
  }))
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    const sql = await getSql();
    if (viewer.role === "technician") {
      await sql.query(
        `update referrer_codes set wallet_address = $2, wallet_type = $3 where id = $1`,
        [data.id, data.walletAddress, data.walletType],
      );
    } else if (viewer.role === "admin") {
      await sql.query(
        `update referrer_codes set wallet_address = $2, wallet_type = $3 where id = $1 and admin_user_id = $4`,
        [data.id, data.walletAddress, data.walletType, viewer.userId],
      );
    } else {
      throw new Error("Not allowed.");
    }
    return { ok: true };
  });

export const adjustWallet = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { clientId: string; wallet: WalletKind; amount: number }) => {
    const amount = Number(data.amount);
    if (!Number.isFinite(amount) || amount === 0) throw new Error("Enter a non-zero amount.");
    return {
      clientId: String(data.clientId ?? "").trim(),
      wallet: data.wallet === "real" ? "real" : "demo",
      amount: Math.round(amount * 100) / 100,
    };
  })
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    assertAdmin(viewer);
    const sql = await getSql();
    // Ensure the client belongs to one of this admin's referrer codes (or technician can do any)
    if (viewer.role === "admin") {
      const ok = await sql`
        select 1 from clients c
        join referrer_codes rc on rc.id = c.referrer_code_id
        where c.id = ${data.clientId} and rc.admin_user_id = ${viewer.userId}
      `;
      if (!ok.length) throw new Error("You can only manage users who used your referrer code.");
    }
    await sql.query(
      `update wallets set cash = cash + $1 where client_id = $2 and kind = $3`,
      [data.amount, data.clientId, data.wallet],
    );
    return { ok: true, message: `Adjusted ${data.wallet} wallet by $${data.amount}` };
  });

export const setNonSignalRule = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { direction: RuleDirection; percent: number; intervalMinutes: number }) => {
    const percent = Number(data.percent);
    const interval = Number(data.intervalMinutes);
    if (data.direction !== "increase" && data.direction !== "decrease") throw new Error("Invalid direction.");
    if (!Number.isFinite(percent) || percent < 1 || percent > 100) throw new Error("Percent must be 1–100.");
    if (!Number.isFinite(interval) || interval < 1) throw new Error("Interval must be at least 1 minute.");
    return { direction: data.direction, percent, intervalMinutes: interval };
  })
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    assertTechnician(viewer);
    const sql = await getSql();
    await sql.query(
      `insert into non_signal_rule (id, direction, percent, interval_minutes, updated_at)
       values ('default', $1, $2, $3, now())
       on conflict (id) do update set direction = $1, percent = $2, interval_minutes = $3, updated_at = now()`,
      [data.direction, data.percent, data.intervalMinutes],
    );
    return { ok: true, message: "Non-signal trade rule updated." };
  });

export const getNonSignalRule = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const viewer = await resolveAccess(context.userId);
    assertTechnician(viewer);
    const sql = await getSql();
    const rows = await sql`select direction, percent, interval_minutes from non_signal_rule where id = 'default'`;
    return rows[0] ?? null;
  });

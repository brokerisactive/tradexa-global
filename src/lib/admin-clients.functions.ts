import { createServerFn } from "@tanstack/react-start";
import { resolveAccess } from "@/lib/access.server";
import { authMiddleware } from "@/lib/auth/middleware";
import { cleanWalletAction, cleanWalletNote } from "@/lib/admin-wallet";
import {
  assertDeskManager,
  getAdminOverview,
  getAdminProfile,
  getManagedClient,
  getAdminDirectoryEntry,
  getTechnicianDirectory,
  listClientLedger,
  listDeskSignals,
  listManagedClients,
  listManagedLedger,
  manageClientWallet,
} from "@/lib/admin-clients.server";
import { closeSignal, publishSignal } from "@/lib/orders.server";
import type { Conviction, RuleDirection, Side, WalletKind } from "@/lib/orders.types";

const CLIENT_ID = /^[a-z0-9-]{2,40}$/i;
const SYMBOL = /^[A-Z0-9.^][A-Z0-9.\-=^]{0,15}$/;

function cleanClientId(value: unknown): string {
  const id = String(value ?? "").trim();
  if (!CLIENT_ID.test(id)) throw new Error("Unknown Customer");
  return id;
}

function cleanSymbol(value: unknown): string {
  const symbol = String(value ?? "")
    .trim()
    .toUpperCase();
  if (!SYMBOL.test(symbol)) throw new Error("Enter a valid ticker");
  return symbol;
}

export const getAdminHome = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const viewer = await resolveAccess(context.userId);
    return getAdminOverview(viewer);
  });

export const getAdminSettings = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const viewer = await resolveAccess(context.userId);
    return getAdminProfile(viewer);
  });

export const getReferredClientList = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const viewer = await resolveAccess(context.userId);
    return listManagedClients(viewer);
  });

export const getReferredClientDetail = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((data: { clientId: string }) => ({ clientId: cleanClientId(data?.clientId) }))
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    const client = await getManagedClient(viewer, data.clientId);
    const ledger = await listClientLedger(client.id);
    return { client, ledger };
  });

export const getAdminActivity = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const viewer = await resolveAccess(context.userId);
    return listManagedLedger(viewer);
  });

export const manageReferredWallet = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: {
    clientId: string;
    action: string;
    amount: number;
    note?: string | null;
    wallet?: WalletKind;
    currency?: string | null;
    idempotencyKey?: string | null;
  }) => {
    const amount = Number(data?.amount);
    if (!Number.isFinite(amount)) throw new Error("Enter a valid amount.");
    return {
      clientId: cleanClientId(data?.clientId),
      action: cleanWalletAction(data?.action),
      amount,
      note: cleanWalletNote(data?.note),
      wallet: data?.wallet === "demo" ? ("demo" as const) : ("real" as const),
      currency: String(data?.currency ?? "USD").toUpperCase(),
      idempotencyKey: String(data?.idempotencyKey ?? "").slice(0, 80) || null,
    };
  })
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    assertDeskManager(viewer);
    if (data.wallet === "demo") {
      throw new Error("Admin finance tools act only on Real wallet balances, never on Demo.");
    }
    return manageClientWallet({
      viewer,
      clientId: data.clientId,
      wallet: "real",
      action: data.action,
      amount: data.amount,
      note: data.note,
      currency: data.currency,
      idempotencyKey: data.idempotencyKey,
    });
  });

export const getAdminSignals = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const viewer = await resolveAccess(context.userId);
    assertDeskManager(viewer);
    return listDeskSignals();
  });

export const postAdminSignal = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: {
    symbol: string;
    side: Side;
    conviction: Conviction;
    note?: string | null;
    ruleDirection?: RuleDirection | null;
    rulePercent?: number | null;
    ruleIntervalMinutes?: number | null;
  }) => {
    const symbol = cleanSymbol(data?.symbol);
    const side: Side = data?.side === "sell" ? "sell" : "buy";
    const conviction: Conviction = data?.conviction === "watch" ? "watch" : "act";
    const note = String(data?.note ?? "").trim().slice(0, 240) || null;
    let ruleDirection: RuleDirection | null = null;
    let rulePercent: number | null = null;
    let ruleIntervalMinutes: number | null = null;
    if (data.ruleDirection === "increase" || data.ruleDirection === "decrease") {
      ruleDirection = data.ruleDirection;
      const p = Number(data.rulePercent);
      const i = Number(data.ruleIntervalMinutes);
      if (!Number.isFinite(p) || p < 1 || p > 100) throw new Error("Rule percent must be 1–100.");
      if (!Number.isFinite(i) || i < 1) throw new Error("Rule interval must be at least 1 minute.");
      rulePercent = p;
      ruleIntervalMinutes = i;
    }
    return { symbol, side, conviction, note, ruleDirection, rulePercent, ruleIntervalMinutes };
  })
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    assertDeskManager(viewer);
    await publishSignal(
      {
        symbol: data.symbol,
        name: data.symbol,
        side: data.side,
        conviction: data.conviction,
        note: data.note,
        ruleDirection: data.ruleDirection,
        rulePercent: data.rulePercent,
        ruleIntervalMinutes: data.ruleIntervalMinutes,
      },
      viewer,
      "real",
    );
    return listDeskSignals();
  });

export const closeAdminSignal = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { id: string }) => {
    const id = String(data?.id ?? "").trim();
    if (!id) throw new Error("Unknown signal");
    return { id };
  })
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    assertDeskManager(viewer);
    await closeSignal(data.id, viewer, "real");
    return listDeskSignals();
  });

export const getAdminDirectory = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const viewer = await resolveAccess(context.userId);
    return getTechnicianDirectory(viewer);
  });

export const getAdminDirectoryDetail = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((data: { adminUserId: string }) => ({ adminUserId: String(data?.adminUserId ?? "").trim() }))
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    if (!data.adminUserId) throw new Error("Unknown Admin.");
    return getAdminDirectoryEntry(viewer, data.adminUserId);
  });

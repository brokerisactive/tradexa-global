import { createServerFn } from "@tanstack/react-start";
import { assertStaff, assertTechnician, claimStaff, listPeople, resolveAccess, setPersonRole, createAdminAccount, sendAdminVerifyCode } from "@/lib/access.server";
import { assertCanManageClient } from "@/lib/admin-clients.server";
import { authMiddleware } from "@/lib/auth/middleware";
import {
  addNote,
  cancelOrder,
  closeSignal,
  fundReal,
  withdrawReal,
  listNotes,
  loadBook,
  openClient,
  orderOwner,
  placeOrder,
  publishSignal,
  setClientStatus,
} from "@/lib/orders.server";
import type { ClientStatus, Conviction, OrderType, Role, Side, WalletKind, RuleDirection } from "@/lib/orders.types";

const SYMBOL = /^[A-Z0-9.^][A-Z0-9.\-=^]{0,15}$/;
const CLIENT_ID = /^[a-z0-9-]{2,40}$/i;

function cleanSymbol(value: unknown): string {
  const symbol = String(value ?? "")
    .trim()
    .toUpperCase();
  if (!SYMBOL.test(symbol)) throw new Error("Enter a valid ticker");
  return symbol;
}

function cleanQty(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n <= 0 || n > 100_000) {
    throw new Error("Enter a quantity up to 100,000");
  }
  return Math.round(n * 1e6) / 1e6;
}

function cleanClientId(value: unknown): string {
  const id = String(value ?? "").trim();
  if (!CLIENT_ID.test(id)) throw new Error("Unknown Client");
  return id;
}

function cleanName(value: unknown): string {
  const name = String(value ?? "")
    .trim()
    .replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 40) {
    throw new Error("Enter a Client name, 2–40 characters.");
  }
  if (!/^[\p{L}\p{M}][\p{L}\p{M}'.\- ]{0,39}$/u.test(name)) {
    throw new Error("Use letters in the Client name.");
  }
  return name;
}

function cleanRole(value: unknown): Role {
  if (value === "technician" || value === "admin" || value === "support" || value === "client") return value;
  throw new Error("Unknown role");
}

function cleanWallet(value: unknown): WalletKind {
  return value === "real" ? "real" : "demo";
}

export const claimDesk = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => claimStaff(context.userId));

export const getViewer = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => resolveAccess(context.userId, { allowMustChangePassword: true }));

export const getBook = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((data: { clientId?: string | null; wallet?: WalletKind } | undefined) => {
    const wallet = cleanWallet(data?.wallet);
    if (data?.clientId == null || data.clientId === "") return { clientId: null as string | null, wallet };
    return { clientId: cleanClientId(data.clientId), wallet };
  })
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    return loadBook(data.clientId, viewer, data.wallet);
  });

export const openAccount = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { name: string }) => ({ name: cleanName(data?.name) }))
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    assertTechnician(viewer);
    return openClient(data.name, viewer);
  });

export const setAccountStatus = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { id: string; status: ClientStatus }) => {
    const id = cleanClientId(data?.id);
    if (data?.status !== "restricted" && data?.status !== "active") {
      throw new Error("Unknown status");
    }
    return { id, status: data.status };
  })
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    await assertCanManageClient(viewer, data.id);
    return setClientStatus(data.id, data.status, viewer);
  });

export const submitOrder = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: {
    clientId: string;
    wallet?: WalletKind;
    symbol: string;
    side: Side;
    orderType: OrderType;
    qty: number;
    limitPrice: number | null;
  }) => {
    const clientId = cleanClientId(data?.clientId);
    const wallet = cleanWallet(data?.wallet);
    const symbol = cleanSymbol(data?.symbol);
    const side: Side = data?.side === "sell" ? "sell" : "buy";
    const orderType: OrderType = data?.orderType === "limit" ? "limit" : "market";
    const qty = cleanQty(data?.qty);
    let limitPrice: number | null = null;
    if (orderType === "limit") {
      const limit = Number(data?.limitPrice);
      if (!Number.isFinite(limit) || limit <= 0 || limit > 10_000_000) {
        throw new Error("Enter a limit price");
      }
      limitPrice = Math.round(limit * 10000) / 10000;
    }
    return { clientId, wallet, symbol, side, orderType, qty, limitPrice };
  })
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    if (viewer.role !== "client") await assertCanManageClient(viewer, data.clientId);
    return placeOrder(data, viewer);
  });

export const pullOrder = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { id: string; clientId?: string | null }) => {
    const id = String(data?.id ?? "").trim();
    if (!/^[0-9a-f-]{16,40}$/i.test(id)) throw new Error("Unknown order");
    const clientId =
      data?.clientId == null || data.clientId === "" ? null : cleanClientId(data.clientId);
    return { id, clientId };
  })
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    const owner = await orderOwner(data.id);
    if (viewer.role === "client") {
      if (owner !== viewer.clientId) throw new Error("That order is not on your wallet.");
    } else if (owner) {
      await assertCanManageClient(viewer, owner);
    }
    return cancelOrder(data.id, data.clientId, viewer);
  });

export const getNotes = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((data: { clientId: string }) => ({ clientId: cleanClientId(data?.clientId) }))
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    await assertCanManageClient(viewer, data.clientId);
    return listNotes(data.clientId);
  });

export const writeNote = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { clientId: string; body: string }) => {
    const clientId = cleanClientId(data?.clientId);
    const body = String(data?.body ?? "").trim().replace(/\s+/g, " ");
    if (body.length < 2 || body.length > 500) throw new Error("Write a note, up to 500 characters.");
    return { clientId, body };
  })
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    await assertCanManageClient(viewer, data.clientId);
    return addNote(data.clientId, viewer.userId, viewer.name, data.body);
  });

export const getPeople = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const viewer = await resolveAccess(context.userId);
    assertTechnician(viewer);
    return listPeople();
  });

export const setRole = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { userId: string; role: Role }) => ({
    userId: String(data?.userId ?? "").trim(),
    role: cleanRole(data?.role),
  }))
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    assertTechnician(viewer);
    if (!data.userId) throw new Error("Unknown person");
    return setPersonRole(viewer.userId, data.userId, data.role);
  });

export const sendAdminCode = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { email: string }) => {
    const email = String(data?.email ?? "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email.");
    return { email };
  })
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    assertTechnician(viewer);
    return sendAdminVerifyCode(data.email);
  });

export const createAdmin = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { email: string; name: string; password: string; referrerCode: string; verificationCode: string }) => {
    const email = String(data?.email ?? "").trim().toLowerCase();
    const name = String(data?.name ?? "").trim();
    const password = String(data?.password ?? "");
    const referrerCode = String(data?.referrerCode ?? "")
      .replace(/[^a-zA-Z0-9]/g, "")
      .toUpperCase();
    const verificationCode = String(data?.verificationCode ?? "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email.");
    if (name.length < 2) throw new Error("Enter a name.");
    if (password.length < 8) throw new Error("Password must be at least 8 characters.");
    if (referrerCode.length < 4) throw new Error("Referrer code must be at least 4 characters.");
    if (!/^\d{6}$/.test(verificationCode)) throw new Error("Enter the 6-digit verification code.");
    return { email, name, password, referrerCode, verificationCode };
  })
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    assertTechnician(viewer);
    return createAdminAccount(data);
  });

export const fundAccount = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { clientId: string; amount: number; wallet?: WalletKind }) => {
    const clientId = cleanClientId(data?.clientId);
    const amount = Number(data?.amount);
    if (!Number.isFinite(amount) || amount < 10 || amount > 1_000_000) {
      throw new Error("Fund between $10 and $1,000,000.");
    }
    return { clientId, amount: Math.round(amount * 100) / 100, wallet: cleanWallet(data?.wallet) };
  })
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    if (viewer.role !== "client") await assertCanManageClient(viewer, data.clientId);
    return fundReal(data.clientId, data.amount, viewer, data.wallet);
  });

export const withdrawAccount = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { clientId: string; amount: number }) => {
    const clientId = cleanClientId(data?.clientId);
    const amount = Number(data?.amount);
    if (!Number.isFinite(amount) || amount < 10 || amount > 1_000_000) {
      throw new Error("Withdraw between $10 and $1,000,000.");
    }
    return { clientId, amount: Math.round(amount * 100) / 100 };
  })
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    if (viewer.role !== "client") await assertCanManageClient(viewer, data.clientId);
    return withdrawReal(data.clientId, data.amount, viewer);
  });

export const postSignal = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: {
    symbol: string;
    side: Side;
    conviction: Conviction;
    note?: string | null;
    wallet?: WalletKind;
    ruleDirection?: RuleDirection | null;
    rulePercent?: number | null;
    ruleIntervalMinutes?: number | null;
  }) => {
    const symbol = cleanSymbol(data?.symbol);
    const side: Side = data?.side === "sell" ? "sell" : "buy";
    const conviction: Conviction = data?.conviction === "act" ? "act" : "watch";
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
    return { symbol, side, conviction, note, wallet: cleanWallet(data?.wallet), ruleDirection, rulePercent, ruleIntervalMinutes };
  })
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    assertStaff(viewer);
    return publishSignal(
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
      data.wallet,
    );
  });

export const retireSignal = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { id: string; wallet?: WalletKind }) => {
    const id = String(data?.id ?? "").trim();
    if (!id) throw new Error("Unknown signal");
    return { id, wallet: cleanWallet(data?.wallet) };
  })
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    assertStaff(viewer);
    return closeSignal(data.id, viewer, data.wallet);
  });

import { createServerFn } from "@tanstack/react-start";
import { resolveAccess } from "@/lib/access.server";
import { authMiddleware } from "@/lib/auth/middleware";
import {
  adjustWalletBalance,
  attachDepositProof,
  confirmDeposit,
  convertCurrency,
  createMt5Account,
  createTicket,
  decideVerification,
  decideWithdrawal,
  findRecipient,
  listLedger,
  listMt5Accounts,
  listPaymentAccounts,
  listPendingDeposits,
  listPendingWithdrawals,
  listTicketMessages,
  listTickets,
  listTradingHistory,
  listVerificationQueue,
  listWallet,
  loadClientGate,
  loadManagedCustomerFinance,
  paymentDetailsFor,
  previewConversion,
  rejectDeposit,
  replyTicket,
  requestDeposit,
  requestWithdrawal,
  resetDemoBalance,
  savePaymentAccount,
  tradeMt5FromSignal,
  setAccountStatus,
  submitVerification,
  transferMt5ToMt5,
  transferMt5ToWallet,
  transferToCustomer,
  transferWalletToMt5,
  verificationHistory,
} from "@/lib/finance.server";
import { asAccountStatus } from "@/lib/account-permissions";
import { asFinanceList } from "@/lib/admin-access";

function clientIdOf(viewer: { role: string; clientId: string | null }) {
  if (viewer.role !== "client" || !viewer.clientId) throw new Error("Client wallet only.");
  return viewer.clientId;
}

function amountOf(value: unknown) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) throw new Error("Enter an amount up to 1,000,000.");
  return Math.round(amount * 10000) / 10000;
}

export const getWalletHome = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const viewer = await resolveAccess(context.userId);
    const clientId = clientIdOf(viewer);
    const { clientFacingTradingAccounts } = await import("@/lib/demo-isolation");
    return {
      wallet: await listWallet(clientId),
      accounts: clientFacingTradingAccounts(await listMt5Accounts(clientId)),
      gate: await loadClientGate(clientId),
    };
  });

export const previewFx = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { from: string; to: string; amount: number }) => ({
    from: String(data.from ?? "").toUpperCase(),
    to: String(data.to ?? "").toUpperCase(),
    amount: amountOf(data.amount),
  }))
  .handler(async ({ data }) => previewConversion(data.from, data.to, data.amount));

export const confirmFx = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { from: string; to: string; amount: number }) => ({
    from: String(data.from ?? "").toUpperCase(),
    to: String(data.to ?? "").toUpperCase(),
    amount: amountOf(data.amount),
  }))
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    return convertCurrency(clientIdOf(viewer), data.from, data.to, data.amount);
  });

export const createTradingAccount = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { kind: string; leverage: number; currency: string; openingDeposit?: unknown; idempotencyKey?: string | null }) => ({
    kind: String(data.kind ?? "real"),
    leverage: Number(data.leverage) || 100,
    currency: String(data.currency ?? "USD").toUpperCase(),
    openingDeposit: data.openingDeposit ?? 0,
    idempotencyKey: String(data.idempotencyKey ?? "").trim().slice(0, 80) || null,
  }))
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    const { clientFacingTradingAccounts } = await import("@/lib/demo-isolation");
    return clientFacingTradingAccounts(await createMt5Account(clientIdOf(viewer), data));
  });

export const moveFunds = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: {
    kind: "wallet_mt5" | "mt5_wallet" | "mt5_mt5" | "wallet_wallet";
    amount: number;
    currency?: string;
    accountId?: string;
    fromAccountId?: string;
    toAccountId?: string;
    recipient?: string;
    sourceAccountId?: string;
    idempotencyKey: string;
  }) => ({
    kind: data.kind,
    amount: amountOf(data.amount),
    currency: String(data.currency ?? "USD").toUpperCase(),
    accountId: String(data.accountId ?? ""),
    fromAccountId: String(data.fromAccountId ?? ""),
    toAccountId: String(data.toAccountId ?? ""),
    recipient: String(data.recipient ?? ""),
    sourceAccountId: String(data.sourceAccountId ?? ""),
    idempotencyKey: String(data.idempotencyKey ?? "").slice(0, 80),
  }))
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    const clientId = clientIdOf(viewer);
    if (!data.idempotencyKey) throw new Error("Missing transfer key.");
    if (data.kind === "wallet_mt5") {
      return transferWalletToMt5({ clientId, accountId: data.accountId, currency: data.currency, amount: data.amount, idempotencyKey: data.idempotencyKey });
    }
    if (data.kind === "mt5_wallet") {
      return transferMt5ToWallet({ clientId, accountId: data.accountId, amount: data.amount, idempotencyKey: data.idempotencyKey });
    }
    if (data.kind === "mt5_mt5") {
      return transferMt5ToMt5({
        clientId,
        fromAccountId: data.fromAccountId,
        toAccountId: data.toAccountId,
        amount: data.amount,
        idempotencyKey: data.idempotencyKey,
      });
    }
    return transferToCustomer({
      clientId,
      recipient: data.recipient,
      currency: data.currency,
      amount: data.amount,
      idempotencyKey: data.idempotencyKey,
      sourceAccountId: data.sourceAccountId || null,
    });
  });

export const lookupRecipient = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { query: string }) => ({ query: String(data.query ?? "") }))
  .handler(async ({ data }) => findRecipient(data.query));

export const startDeposit = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { currency: string; amount: number; paymentMethodId: string; autoMt5Id?: string | null; wallet?: string | null; idempotencyKey?: string | null }) => ({
    currency: String(data.currency ?? "USD").toUpperCase(),
    amount: amountOf(data.amount),
    paymentMethodId: String(data.paymentMethodId ?? ""),
    autoMt5Id: data.autoMt5Id ? String(data.autoMt5Id) : null,
    wallet: data.wallet ? String(data.wallet) : "real",
    idempotencyKey: String(data.idempotencyKey ?? "").trim().slice(0, 80) || null,
  }))
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    if (!data.paymentMethodId) throw new Error("Choose a payment method.");
    return requestDeposit({ clientId: clientIdOf(viewer), ...data });
  });

export const uploadDepositProof = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { depositId: string; fileName: string; fileData: string }) => ({
    depositId: String(data.depositId ?? ""),
    fileName: String(data.fileName ?? "proof"),
    fileData: String(data.fileData ?? ""),
  }))
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    return attachDepositProof(clientIdOf(viewer), data.depositId, data.fileName, data.fileData);
  });

export const startWithdrawal = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { currency: string; amount: number; destination: string; source?: string | null }) => ({
    currency: String(data.currency ?? "USD").toUpperCase(),
    amount: amountOf(data.amount),
    destination: String(data.destination ?? "").trim(),
    source: data.source ? String(data.source) : "real",
  }))
  .handler(async ({ context, data }) => {
    if (data.destination.length < 4) throw new Error("Enter payout destination details.");
    const viewer = await resolveAccess(context.userId);
    return requestWithdrawal({ clientId: clientIdOf(viewer), ...data });
  });

export const getFinanceHistory = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((data: { category?: string | null } | undefined) => ({ category: data?.category ? String(data.category) : null }))
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    const clientId = clientIdOf(viewer);
    return {
      ledger: await listLedger(clientId, data.category),
      trades: await listTradingHistory(clientId, { wallet: "real" }),
    };
  });

export const getProfileFinance = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const viewer = await resolveAccess(context.userId);
    const clientId = clientIdOf(viewer);
    return {
      gate: await loadClientGate(clientId),
      history: await verificationHistory(clientId),
    };
  });

export const sendVerification = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { docType: string; details: string; fileName?: string | null; fileData?: string | null }) => ({
    docType: String(data.docType ?? "").trim(),
    details: String(data.details ?? "").trim(),
    fileName: data.fileName ? String(data.fileName) : null,
    fileData: data.fileData ? String(data.fileData) : null,
  }))
  .handler(async ({ context, data }) => {
    if (data.docType.length < 2 || data.details.length < 4) throw new Error("Enter the document type and details.");
    const viewer = await resolveAccess(context.userId);
    return submitVerification(clientIdOf(viewer), data.docType, data.details, data.fileName, data.fileData);
  });

export const openSupportTicket = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { subject: string; body: string; fileName?: string | null; fileData?: string | null }) => ({
    subject: String(data.subject ?? "").trim(),
    body: String(data.body ?? "").trim(),
    fileName: data.fileName ? String(data.fileName) : null,
    fileData: data.fileData ? String(data.fileData) : null,
  }))
  .handler(async ({ context, data }) => {
    if (data.subject.length < 3 || (data.body.length < 1 && !data.fileData)) {
      throw new Error("Enter a subject and message.");
    }
    const viewer = await resolveAccess(context.userId);
    return createTicket(clientIdOf(viewer), viewer, data.subject, data.body, data.fileName, data.fileData);
  });

export const getSupportInbox = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const viewer = await resolveAccess(context.userId);
    return listTickets(viewer);
  });

export const getSupportThread = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { ticketId: string }) => ({ ticketId: String(data.ticketId ?? "") }))
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    return listTicketMessages(data.ticketId, viewer);
  });

export const sendSupportReply = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { ticketId: string; body: string; fileName?: string | null; fileData?: string | null }) => ({
    ticketId: String(data.ticketId ?? ""),
    body: String(data.body ?? "").trim(),
    fileName: data.fileName ? String(data.fileName) : null,
    fileData: data.fileData ? String(data.fileData) : null,
  }))
  .handler(async ({ context, data }) => {
    if (data.body.length < 1 && !data.fileData) throw new Error("Write a reply.");
    const viewer = await resolveAccess(context.userId);
    return replyTicket(data.ticketId, viewer, data.body, data.fileName, data.fileData);
  });

export const getSupportChatState = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const viewer = await resolveAccess(context.userId);
    const { clientSupportChatState } = await import("@/lib/support.server");
    return clientSupportChatState(viewer);
  });

export const getSupportBadge = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const viewer = await resolveAccess(context.userId);
    const { supportUnreadCount } = await import("@/lib/support.server");
    return { unread: await supportUnreadCount(viewer) };
  });

export const closeSupportTicket = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { ticketId: string }) => ({ ticketId: String(data.ticketId ?? "") }))
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    const { closeSupportTicket: closeTicket } = await import("@/lib/support.server");
    return closeTicket(data.ticketId, viewer);
  });

function text(value: unknown) {
  if (value == null) return "";
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

function num(value: unknown) {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

export const getAdminFinance = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const viewer = await resolveAccess(context.userId);
    if (viewer.role !== "admin" && viewer.role !== "technician") {
      throw new Error("Staff only.");
    }
    const deposits = asFinanceList(await listPendingDeposits(viewer));
    const withdrawals = asFinanceList((await listPendingWithdrawals(viewer)) as Array<Record<string, unknown>>);
    const verifications = asFinanceList((await listVerificationQueue(viewer)) as Array<Record<string, unknown>>);
    const tickets = asFinanceList(await listTickets(viewer));
    const { listNotifications, listPaymentMethods, unreadNotificationCount } = await import("@/lib/deposit.server");
    return {
      deposits: deposits.map((row) => ({
        id: text(row.id),
        ref: text(row.ref),
        clientId: text(row.clientId),
        clientName: text(row.clientName),
        currency: text(row.currency),
        amount: num(row.amount),
        status: text(row.status),
        statusLabel: text(row.statusLabel),
        paymentMethodName: text(row.paymentMethodName),
        paymentLabel: text(row.paymentLabel),
        paymentDetails: text(row.paymentDetails),
        paymentWindowHours: row.paymentWindowHours == null ? null : num(row.paymentWindowHours),
        expiresAt: text(row.expiresAt),
        proof_name: text(row.proofName),
        proof_url: text(row.proofUrl),
        decisionNote: text(row.decisionNote),
      })),
      methods: asFinanceList(await listPaymentMethods(true)),
      notifications: asFinanceList(await listNotifications(viewer.userId)),
      unreadNotifications: await unreadNotificationCount(viewer.userId),
      withdrawals: withdrawals.map((row) => ({
        id: text(row.id),
        ref: text(row.ref),
        currency: text(row.currency),
        amount: num(row.amount),
        status: text(row.status),
        destination: text(row.destination),
      })),
      verifications: verifications.map((row) => ({
        id: text(row.id),
        client_id: text(row.client_id),
        name: text(row.name),
        doc_type: text(row.doc_type),
        details: text(row.details),
        verification_status: text(row.verification_status),
      })),
      tickets: tickets.map((row) => ({
        id: row.id,
        subject: row.subject,
        status: row.status,
        client_id: row.client_id,
        client_name: "client_name" in row ? row.client_name : null,
        unread: "unread" in row ? row.unread : 0,
      })),
    };
  });

export const reviewDeposit = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { ref: string; approve: boolean; amount?: number; note?: string }) => ({
    ref: String(data.ref ?? ""),
    approve: Boolean(data.approve),
    amount: Number(data.amount ?? 0),
    note: String(data.note ?? ""),
  }))
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    if (data.approve) return confirmDeposit({ depositRef: data.ref, amount: data.amount, actor: viewer, note: data.note });
    if (data.note.trim().length < 2) throw new Error("Add a rejection reason.");
    return rejectDeposit(data.ref, viewer, data.note);
  });

export const reviewWithdrawal = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { ref: string; approve: boolean; payoutRef?: string; note?: string }) => ({
    ref: String(data.ref ?? ""),
    approve: Boolean(data.approve),
    payoutRef: String(data.payoutRef ?? ""),
    note: String(data.note ?? ""),
  }))
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    return decideWithdrawal({ ref: data.ref, actor: viewer, approve: data.approve, payoutRef: data.payoutRef, note: data.note });
  });

export const reviewVerification = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { clientId: string; decision: "approved" | "rejected"; note: string }) => ({
    clientId: String(data.clientId ?? ""),
    decision: data.decision === "rejected" ? "rejected" as const : "approved" as const,
    note: String(data.note ?? "").trim(),
  }))
  .handler(async ({ context, data }) => {
    if (data.note.length < 2) throw new Error("Add a decision note.");
    const viewer = await resolveAccess(context.userId);
    return decideVerification({ clientId: data.clientId, actor: viewer, decision: data.decision, note: data.note });
  });

export const updateClientAccountStatus = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { clientId: string; status: string }) => ({
    clientId: String(data.clientId ?? ""),
    status: asAccountStatus(data.status),
  }))
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    return setAccountStatus(data.clientId, viewer, data.status);
  });

export const postWalletAdjustment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { clientId: string; currency: string; amount: number; category: "Adjustment" | "Refund"; note: string; wallet?: string | null }) => ({
    clientId: String(data.clientId ?? ""),
    currency: String(data.currency ?? "USD").toUpperCase(),
    amount: Number(data.amount),
    category: data.category === "Refund" ? "Refund" as const : "Adjustment" as const,
    note: String(data.note ?? "").trim(),
    wallet: data.wallet ? String(data.wallet) : "real",
  }))
  .handler(async ({ context, data }) => {
    if (!Number.isFinite(data.amount) || data.amount === 0) throw new Error("Enter a non-zero amount.");
    if (data.note.length < 2) throw new Error("Add a note.");
    const viewer = await resolveAccess(context.userId);
    return adjustWalletBalance({ ...data, actor: viewer });
  });

export const saveAdminPaymentAccount = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { currency: string; label: string; details: string; asDefault?: boolean; adminUserId?: string | null }) => ({
    currency: String(data.currency ?? "USD").toUpperCase(),
    label: String(data.label ?? "").trim(),
    details: String(data.details ?? "").trim(),
    asDefault: Boolean(data.asDefault),
    adminUserId: data.adminUserId ? String(data.adminUserId) : null,
  }))
  .handler(async ({ context, data }) => {
    if (data.label.length < 2 || data.details.length < 4) throw new Error("Enter the payment account label and details.");
    const viewer = await resolveAccess(context.userId);
    return savePaymentAccount(viewer, data);
  });

export const getAdminPaymentAccounts = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((data: { adminUserId?: string | null } | undefined) => ({
    adminUserId: data?.adminUserId ? String(data.adminUserId) : null,
  }))
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    return listPaymentAccounts(viewer, data.adminUserId);
  });

export const getManagedCustomerFinance = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((data: { clientId: string }) => ({ clientId: String(data?.clientId ?? "").trim() }))
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    if (!data.clientId) throw new Error("Unknown Client.");
    return loadManagedCustomerFinance(viewer, data.clientId);
  });

export const resetCustomerDemoBalance = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const viewer = await resolveAccess(context.userId);
    return resetDemoBalance(clientIdOf(viewer));
  });

export const followSignalTrade = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { accountId?: string; wallet?: string; symbol: string; side: "buy" | "sell"; qty: number }) => ({
    accountId: String(data.accountId ?? ""),
    wallet: data.wallet === "demo" ? ("demo" as const) : ("real" as const),
    symbol: String(data.symbol ?? "").toUpperCase(),
    side: data.side === "sell" ? ("sell" as const) : ("buy" as const),
    qty: Number(data.qty) || 1,
  }))
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    const { followClientSignalTrade } = await import("@/lib/finance.server");
    return followClientSignalTrade({ clientId: clientIdOf(viewer), viewer, ...data });
  });

export const getDepositPaymentHint = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { currency: string }) => ({ currency: String(data.currency ?? "USD").toUpperCase() }))
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    return paymentDetailsFor(clientIdOf(viewer), data.currency);
  });

export const getDepositHome = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const viewer = await resolveAccess(context.userId);
    const { depositHomeForClient } = await import("@/lib/deposit.server");
    return depositHomeForClient(clientIdOf(viewer));
  });

export const getClientDepositRequest = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { depositId: string }) => ({ depositId: String(data.depositId ?? "") }))
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    const { getClientDeposit } = await import("@/lib/deposit.server");
    return getClientDeposit(clientIdOf(viewer), data.depositId);
  });

export const attachDepositDetails = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { depositId: string; label: string; details: string }) => ({
    depositId: String(data.depositId ?? ""),
    label: String(data.label ?? "").trim(),
    details: String(data.details ?? "").trim(),
  }))
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    const { attachDepositPaymentDetails } = await import("@/lib/deposit.server");
    return attachDepositPaymentDetails(viewer, data);
  });

export const saveManagedPaymentMethod = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { id?: string | null; name: string; active?: boolean }) => ({
    id: data.id ? String(data.id) : null,
    name: String(data.name ?? "").trim(),
    active: data.active !== false,
  }))
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    const { savePaymentMethod } = await import("@/lib/deposit.server");
    return savePaymentMethod(viewer, data);
  });

export const saveManagedClientPaymentDetails = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: {
    clientId: string;
    currency: string;
    methodId?: string | null;
    bankName: string;
    accountName: string;
    accountNumber: string;
    sortCode?: string | null;
    iban?: string | null;
    swift?: string | null;
    instructions?: string | null;
    visibleHours?: number | null;
  }) => ({
    clientId: String(data.clientId ?? ""),
    currency: String(data.currency ?? "").toUpperCase(),
    methodId: data.methodId ? String(data.methodId) : null,
    bankName: String(data.bankName ?? "").trim(),
    accountName: String(data.accountName ?? "").trim(),
    accountNumber: String(data.accountNumber ?? "").trim(),
    sortCode: String(data.sortCode ?? "").trim(),
    iban: String(data.iban ?? "").trim(),
    swift: String(data.swift ?? "").trim(),
    instructions: String(data.instructions ?? "").trim(),
    visibleHours: data.visibleHours == null ? 2 : Number(data.visibleHours),
  }))
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    const { saveClientPaymentDetails } = await import("@/lib/deposit.server");
    return saveClientPaymentDetails(viewer, data);
  });

export const deleteManagedClientPaymentDetails = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { clientId: string; currency: string }) => ({
    clientId: String(data.clientId ?? ""),
    currency: String(data.currency ?? "").toUpperCase(),
  }))
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    const { deleteClientPaymentDetails } = await import("@/lib/deposit.server");
    return deleteClientPaymentDetails(viewer, data.clientId, data.currency);
  });

export const getManagedClientPaymentDetails = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { clientId: string }) => ({ clientId: String(data.clientId ?? "") }))
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    const { listManagedClientPaymentDetails } = await import("@/lib/deposit.server");
    return listManagedClientPaymentDetails(viewer, data.clientId);
  });

export const getOwnCurrencyPaymentDetails = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { currency: string }) => ({ currency: String(data.currency ?? "USD").toUpperCase() }))
  .handler(async ({ context, data }) => {
    const viewer = await resolveAccess(context.userId);
    const { clientCurrencyPaymentDetails } = await import("@/lib/deposit.server");
    return clientCurrencyPaymentDetails(clientIdOf(viewer), data.currency);
  });

export const getInboxNotifications = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const viewer = await resolveAccess(context.userId);
    const { listNotifications, unreadNotificationCount } = await import("@/lib/deposit.server");
    return {
      notifications: await listNotifications(viewer.userId),
      unread: await unreadNotificationCount(viewer.userId),
    };
  });

export const markInboxRead = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const viewer = await resolveAccess(context.userId);
    const { markNotificationsRead } = await import("@/lib/deposit.server");
    return markNotificationsRead(viewer.userId);
  });

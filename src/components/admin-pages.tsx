import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Copy } from "lucide-react";
import {
  closeAdminSignal,
  getAdminActivity,
  getAdminHome,
  getAdminSettings,
  getAdminSignals,
  getReferredClientDetail,
  getReferredClientList,
  manageReferredWallet,
  postAdminSignal,
} from "@/lib/admin-clients.functions";
import type { AdminOverview, AdminProfile, ReferredClient, WalletLedgerRow } from "@/lib/admin-clients.server";
import type { Signal, Side } from "@/lib/orders.types";
import { updateReferrerCode } from "@/lib/rules.functions";
import { when } from "@/components/admin-shell";
import type { WalletAction } from "@/lib/admin-wallet";
import { WalletAmount } from "@/components/wallet-amount";
import { accountStatusLabel, verificationLabel } from "@/lib/account-permissions";
import { filterCustomersByAdmin, parseCustomerAdminFilter } from "@/lib/customer-filter";
import { getAdminDirectory } from "@/lib/admin-clients.functions";
import type { TechnicianDirectory } from "@/lib/admin-clients.server";
import {
  getManagedCustomerFinance,
  getSupportThread,
  postWalletAdjustment,
  reviewDeposit,
  reviewVerification,
  reviewWithdrawal,
  sendSupportReply,
  updateClientAccountStatus,
} from "@/lib/finance.functions";
import { getViewer } from "@/lib/orders.functions";
import type { Viewer } from "@/lib/orders.types";
import { CustomerPasswordCard } from "@/components/customer-password-card";

function messageOf(error: unknown) {
  return error instanceof Error && error.message ? error.message : "Something went wrong.";
}

function formatBalances(customer: ReferredClient) {
  if (customer.walletBalances.length === 0) return "Wallet opens on first finance view";
  return customer.walletBalances
    .map((row) => `${row.currency} ${row.available.toFixed(2)}`)
    .join(" · ");
}

export function AdminOverviewPage() {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    void getAdminHome()
      .then(setData)
      .catch((caught) => setError(messageOf(caught)));
  }, []);

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(code);
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      setCopied(null);
    }
  }

  if (error) return <PageFrame title="Overview">{<p className="text-sm text-down">{error}</p>}</PageFrame>;
  if (!data) return <PageFrame title="Overview">{<p className="text-sm text-muted">Loading the desk…</p>}</PageFrame>;

  const technician = data.scope === "technician";

  return (
    <PageFrame title="Overview" kicker={technician ? "TwinkleTechnician" : "Admin desk"}>
      <p className="text-sm text-muted">
        Signed in as {data.name}.{" "}
        {technician
          ? "Manage Admins and Customers in separate workspaces. Admins own referrer codes; Customers only use an Admin code at registration."
          : "Customers who register with your Admin referrer code appear under My Customers."}
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Customers" value={String(data.clientCount)} />
        <StatCard
          label="Real wallet total"
          value={<WalletAmount amount={data.realTotal} kind="real" />}
        />
        <StatCard
          label="Demo wallet total"
          value={<WalletAmount amount={data.demoTotal} kind="demo" />}
        />
        <StatCard label="Open signals" value={String(data.openSignals)} />
      </div>

      {!technician && (
        <section className="mt-5 rounded-2xl border border-border bg-surface p-4">
          <h2 className="font-display text-xl">Your Admin referrer codes</h2>
          {data.referrerCodes.length === 0 ? (
            <p className="mt-2 text-sm text-muted">No Admin referrer code is assigned yet.</p>
          ) : (
            <ul className="mt-3 grid gap-2">
              {data.referrerCodes.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border px-3 py-2">
                  <span className="font-medium tracking-wide">{row.code}</span>
                  <button
                    type="button"
                    onClick={() => void copy(row.code)}
                    className="inline-flex h-11 items-center gap-2 rounded-xl border border-border px-3 text-sm"
                  >
                    <Copy className="size-4" />
                    {copied === row.code ? "Copied" : "Copy"}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-border bg-surface p-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-xl">Recent Customers</h2>
            <Link to="/admin/clients" className="text-sm text-primary">
              View all
            </Link>
          </div>
          {data.recentClients.length === 0 ? (
            <p className="mt-3 text-sm text-muted">
              {technician ? "No Customers yet." : "No Customer has registered with your Admin referrer code yet."}
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {data.recentClients.map((client) => (
                <li key={client.id}>
                  <Link to="/admin/clients/$clientId" params={{ clientId: client.id }} className="flex items-center justify-between gap-3 py-3">
                    <span>
                      <span className="block font-medium">{client.name}</span>
                      <span className="text-xs text-muted">{client.email || client.code}</span>
                    </span>
                    <WalletAmount amount={client.realCash} kind="real" className="text-sm" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="rounded-2xl border border-border bg-surface p-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-xl">Recent wallet activity</h2>
            <Link to="/admin/activity" className="text-sm text-primary">
              View all
            </Link>
          </div>
          <LedgerList rows={data.recentLedger} empty="No wallet credits or debits yet." />
        </section>
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        {technician && (
          <Link to="/admin/admins" className="inline-flex h-11 items-center rounded-xl border border-border px-4 text-sm">
            Manage Admins
          </Link>
        )}
        <Link to="/admin/clients" className="inline-flex h-11 items-center rounded-xl bg-primary px-4 text-sm font-medium text-primary-fg">
          {technician ? "Manage Customers" : "My Customers"}
        </Link>
        <Link to="/admin/signals" className="inline-flex h-11 items-center rounded-xl border border-border px-4 text-sm">
          Generate Signal
        </Link>
        <Link to="/desk" className="inline-flex h-11 items-center rounded-xl border border-border px-4 text-sm">
          Trading Desk
        </Link>
      </div>
    </PageFrame>
  );
}

export function AdminClientsPage({ adminFilter }: { adminFilter?: string }) {
  const navigate = useNavigate();
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [clients, setClients] = useState<ReferredClient[] | null>(null);
  const [directory, setDirectory] = useState<TechnicianDirectory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const filter = parseCustomerAdminFilter(adminFilter);

  useEffect(() => {
    void getViewer().then(setViewer).catch(() => setViewer(null));
    void getReferredClientList()
      .then(setClients)
      .catch((caught) => setError(messageOf(caught)));
  }, []);

  useEffect(() => {
    if (viewer?.role !== "technician") return;
    void getAdminDirectory()
      .then(setDirectory)
      .catch(() => setDirectory(null));
  }, [viewer?.role]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const scoped = viewer?.role === "technician" ? filterCustomersByAdmin(clients ?? [], filter) : (clients ?? []);
    if (!q) return scoped;
    return scoped.filter((client) =>
      [client.name, client.email, client.username, client.code, client.referrerCode, client.adminName]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q)),
    );
  }, [clients, query, filter, viewer?.role]);

  const technician = viewer?.role === "technician";

  return (
    <PageFrame
      title={technician ? "Manage Customers" : "My Customers"}
      kicker={
        technician
          ? filter === "all"
            ? "All Customers"
            : filter === "unreferred"
              ? "Unreferred Customers"
              : "Customers for one Admin"
          : "Referred Customers"
      }
    >
      <p className="text-sm text-muted">
        {technician
          ? "View every Customer, the Admin they registered under, and that Admin’s referrer code. Customers do not own referrer codes."
          : "Open a Customer to manage wallets, verification, deposits, and withdrawals. You only see Customers who registered with your Admin referrer code."}
      </p>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search name, email, or account"
          className="h-11 w-full rounded-xl border border-border bg-surface px-3 outline-none placeholder:text-muted focus:border-primary sm:max-w-sm"
        />
        {technician && (
          <select
            value={filter}
            onChange={(event) => {
              const next = event.target.value;
              void navigate({ to: "/admin/clients", search: next === "all" ? {} : { admin: next } });
            }}
            className="h-11 rounded-xl border border-border bg-surface px-3 text-sm"
            aria-label="Filter Customers by Admin"
          >
            <option value="all">All Customers</option>
            <option value="unreferred">Unreferred Customers</option>
            {(directory?.admins ?? []).map((admin) => (
              <option key={admin.userId} value={admin.userId}>
                {admin.name} · {admin.referrerCodes.join(", ") || "no code"}
              </option>
            ))}
          </select>
        )}
      </div>
      {error && <p className="mt-3 text-sm text-down">{error}</p>}
      {!clients ? (
        <p className="mt-4 text-sm text-muted">Loading Customers…</p>
      ) : visible.length === 0 ? (
        <p className="mt-4 text-sm text-muted">{query || filter !== "all" ? "No matching Customers." : "No Customers have used your Admin referrer code yet."}</p>
      ) : (
        <ul className="mt-4 grid gap-2">
          {visible.map((client) => (
            <li key={client.id}>
              <Link
                to="/admin/clients/$clientId"
                params={{ clientId: client.id }}
                className="flex flex-col gap-2 rounded-2xl border border-border bg-surface px-4 py-3 hover:bg-surface-2 sm:flex-row sm:items-center sm:justify-between"
              >
                <span>
                  <span className="block font-medium">{client.name}</span>
                  <span className="text-xs text-muted">
                    {client.email || "No email"}
                    {client.username ? ` · @${client.username}` : ""} · {client.code}
                  </span>
                  <span className="mt-1 block text-xs text-muted">
                    Linked Admin {client.adminName || "Unreferred"}
                    {client.referrerCode ? ` · Admin referrer ${client.referrerCode}` : ""}
                    {` · ${verificationLabel(client.verificationStatus)} · ${accountStatusLabel(client.accountStatus)}`}
                  </span>
                  <span className="mt-1 block text-xs text-muted">{formatBalances(client)}</span>
                </span>
                <span className="text-sm tabular-nums">
                  Real <WalletAmount amount={client.realCash} kind="real" />
                  <span className="text-muted"> · Demo <WalletAmount amount={client.demoCash} kind="demo" /></span>
                  <span className="block text-xs text-muted sm:text-right">Joined {when(client.createdAt)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </PageFrame>
  );
}

export function AdminClientDetailPage({ clientId }: { clientId: string }) {
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [client, setClient] = useState<ReferredClient | null>(null);
  const [ledger, setLedger] = useState<WalletLedgerRow[]>([]);
  const [finance, setFinance] = useState<Awaited<ReturnType<typeof getManagedCustomerFinance>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [action, setAction] = useState<WalletAction>("credit");
  const [currency, setCurrency] = useState("USD");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [adjustCurrency, setAdjustCurrency] = useState("USD");
  const [adjustAmount, setAdjustAmount] = useState("0");
  const [adjustNote, setAdjustNote] = useState("");
  const [ticketId, setTicketId] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [thread, setThread] = useState<Array<{ id: string; author_name: string; body: string }>>([]);

  async function load() {
    const next = await getReferredClientDetail({ data: { clientId } });
    setClient(next.client);
    setLedger(next.ledger);
    setFinance(await getManagedCustomerFinance({ data: { clientId } }));
  }

  useEffect(() => {
    void getViewer().then(setViewer).catch(() => setViewer(null));
    void load().catch((caught) => setError(messageOf(caught)));
  }, [clientId]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setFlash(null);
    try {
      const result = await manageReferredWallet({
        data: { clientId, action, amount: Number(amount), note, wallet: "real", currency, idempotencyKey: crypto.randomUUID() },
      });
      setClient(result.client);
      setLedger(result.ledger);
      setFlash(result.message);
      setAmount("");
      setNote("");
      await load();
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  }

  const technician = viewer?.role === "technician";

  return (
    <PageFrame title={client?.name ?? "Customer"} kicker={technician ? "Manage Customers" : "My Customers"}>
      <Link to="/admin/clients" className="text-sm text-primary">
        ← Back to {technician ? "Manage Customers" : "My Customers"}
      </Link>
      {error && <p className="mt-3 text-sm text-down">{error}</p>}
      {flash && <p className="mt-3 text-sm text-up">{flash}</p>}
      {!client ? (
        <p className="mt-4 text-sm text-muted">Loading Customer…</p>
      ) : (
        <>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Real wallet" value={<WalletAmount amount={client.realCash} kind="real" />} />
            <StatCard label="Demo wallet" value={<WalletAmount amount={client.demoCash} kind="demo" />} />
            <StatCard label="Account" value={client.code} />
            <StatCard label="Account status" value={accountStatusLabel(client.accountStatus)} />
          </dl>
          <section className="mt-4 rounded-2xl border border-border bg-surface p-4">
            <h2 className="font-display text-xl">Customer details</h2>
            <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
              <Detail label="Email" value={client.email || "—"} />
              <Detail label="Username" value={client.username ? `@${client.username}` : "—"} />
              <Detail label="Linked Admin" value={client.adminName || "Unreferred"} />
              <Detail label="Admin referrer code" value={client.referrerCode || "—"} />
              <Detail label="Verification" value={verificationLabel(client.verificationStatus)} />
              <Detail label="Joined" value={when(client.createdAt)} />
            </dl>
            <label className="mt-4 grid gap-1 text-xs text-muted">
              Account status
              <select
                className="h-11 rounded-xl border border-border bg-surface-2 px-3 text-sm text-fg"
                value={client.accountStatus}
                onChange={(event) =>
                  void updateClientAccountStatus({ data: { clientId, status: event.target.value } })
                    .then(() => load())
                    .catch((caught) => setError(messageOf(caught)))
                }
              >
                <option value="active">Active</option>
                <option value="restricted">Restricted</option>
                <option value="suspended">Suspended</option>
                <option value="closed">Closed</option>
              </select>
            </label>
          </section>

          {technician && <CustomerPasswordCard clientId={clientId} />}

          <section className="mt-4 rounded-2xl border border-border bg-surface p-4">
            <h2 className="font-display text-xl">Multi-currency wallet</h2>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {(finance?.wallet.balances ?? client.walletBalances).map((row) => (
                <li key={row.currency} className="rounded-xl border border-border px-3 py-2 text-sm">
                  <p className="text-xs text-muted">{row.currency}</p>
                  <p>
                    Available <WalletAmount amount={row.available} kind="real" currency={row.currency} />
                  </p>
                  <p className="text-xs text-muted">
                    Locked <WalletAmount amount={row.locked} kind="real" currency={row.currency} />
                  </p>
                </li>
              ))}
            </ul>
          </section>

          <section className="mt-4 rounded-2xl border border-border bg-surface p-4">
            <h2 className="font-display text-xl">Manage Real wallet</h2>
            <p className="mt-1 text-sm text-muted">Credit, debit, or set this Customer’s Real balance in one of their wallet currencies. The wallet cannot go below zero.</p>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {(finance?.wallet.balances ?? client.walletBalances).map((row) => (
                <li key={`manage-${row.currency}`} className="rounded-xl border border-border px-3 py-2 text-sm">
                  {row.currency}{" "}
                  <WalletAmount amount={row.available} kind="real" currency={row.currency} />
                </li>
              ))}
            </ul>
            <form onSubmit={(event) => void submit(event)} className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-xs text-muted">
                Action
                <select
                  value={action}
                  onChange={(event) => setAction(event.target.value as WalletAction)}
                  className="h-11 rounded-xl border border-border bg-surface-2 px-3 text-sm text-fg"
                >
                  <option value="credit">Credit (add funds)</option>
                  <option value="debit">Debit (deduct funds)</option>
                  <option value="set">Set balance</option>
                </select>
              </label>
              <label className="grid gap-1 text-xs text-muted">
                Currency
                <select
                  value={currency}
                  onChange={(event) => setCurrency(event.target.value)}
                  className="h-11 rounded-xl border border-border bg-surface-2 px-3 text-sm text-fg"
                >
                  {(finance?.wallet.balances ?? client.walletBalances).map((row) => (
                    <option key={row.currency} value={row.currency}>{row.currency}</option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-xs text-muted sm:col-span-2">
                Amount ({currency})
                <input
                  inputMode="decimal"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  className="h-11 rounded-xl border border-border bg-surface-2 px-3 text-sm text-fg outline-none focus:border-primary"
                  required
                />
                {Number(amount) > 0 && (
                  <span className="text-sm">
                    <WalletAmount amount={Number(amount)} kind="real" currency={currency} />
                  </span>
                )}
              </label>
              <label className="grid gap-1 text-xs text-muted sm:col-span-2">
                Note (optional)
                <input
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="Wire received, correction…"
                  className="h-11 rounded-xl border border-border bg-surface-2 px-3 text-sm text-fg outline-none focus:border-primary"
                />
              </label>
              <button type="submit" disabled={busy} className="h-11 rounded-xl bg-primary font-medium text-primary-fg disabled:opacity-40 sm:col-span-2">
                {busy ? "Saving…" : "Update Real wallet"}
              </button>
            </form>
          </section>

          <section className="mt-4 rounded-2xl border border-border bg-surface p-4">
            <h2 className="font-display text-xl">Deposits</h2>
            <ul className="mt-3 grid gap-3">
              {(finance?.deposits ?? []).length === 0 && <li className="text-sm text-muted">No deposit requests.</li>}
              {(finance?.deposits ?? []).map((row) => (
                <li key={String(row.id)} className="rounded-xl border border-border p-3 text-sm">
                  <p>{String(row.ref)} · {String(row.currency)} {String(row.amount)} · {String(row.status)}</p>
                  {String(row.status) === "pending" && (
                    <div className="mt-2 flex gap-2">
                      <button type="button" className="h-10 rounded-xl bg-primary px-3 text-primary-fg" onClick={() => void reviewDeposit({ data: { ref: String(row.ref), approve: true, amount: Number(row.amount) } }).then(load)}>
                        Approve
                      </button>
                      <button type="button" className="h-10 rounded-xl border border-border px-3" onClick={() => void reviewDeposit({ data: { ref: String(row.ref), approve: false, note: "Rejected" } }).then(load)}>
                        Reject
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <section className="mt-4 rounded-2xl border border-border bg-surface p-4">
            <h2 className="font-display text-xl">Withdrawals</h2>
            <ul className="mt-3 grid gap-3">
              {(finance?.withdrawals ?? []).length === 0 && <li className="text-sm text-muted">No withdrawal requests.</li>}
              {(finance?.withdrawals ?? []).map((row) => (
                <li key={String(row.id)} className="rounded-xl border border-border p-3 text-sm">
                  <p>{String(row.ref)} · {String(row.currency)} {String(row.amount)} · {String(row.status)}</p>
                  <p className="text-xs text-muted">{String(row.destination ?? "")}</p>
                  {String(row.status) === "pending" && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="h-10 rounded-xl bg-primary px-3 text-primary-fg"
                        onClick={() => {
                          const payoutRef = window.prompt("Payout reference") ?? "";
                          void reviewWithdrawal({ data: { ref: String(row.ref), approve: true, payoutRef } }).then(load);
                        }}
                      >
                        Approve and record payout
                      </button>
                      <button type="button" className="h-10 rounded-xl border border-border px-3" onClick={() => void reviewWithdrawal({ data: { ref: String(row.ref), approve: false, note: "Rejected" } }).then(load)}>
                        Reject and unlock
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <section className="mt-4 rounded-2xl border border-border bg-surface p-4">
            <h2 className="font-display text-xl">Identity verification</h2>
            <p className="mt-1 text-sm text-muted">{verificationLabel(client.verificationStatus)}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="h-10 rounded-xl bg-primary px-3 text-primary-fg" onClick={() => void reviewVerification({ data: { clientId, decision: "approved", note: "Documents accepted" } }).then(load)}>
                Approve
              </button>
              <button type="button" className="h-10 rounded-xl border border-border px-3" onClick={() => void reviewVerification({ data: { clientId, decision: "rejected", note: "Documents rejected" } }).then(load)}>
                Reject
              </button>
            </div>
          </section>

          <section className="mt-4 rounded-2xl border border-border bg-surface p-4">
            <h2 className="font-display text-xl">Real wallet adjustment or refund</h2>
            <p className="mt-1 text-sm text-muted">Adjustments and refunds post to the Real multi-currency wallet only. Demo cannot be credited, debited, or set from finance tools.</p>
            <form
              className="mt-3 grid gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void postWalletAdjustment({
                  data: {
                    clientId,
                    currency: adjustCurrency,
                    amount: Number(adjustAmount),
                    category: Number(adjustAmount) > 0 ? "Refund" : "Adjustment",
                    note: adjustNote,
                  },
                })
                  .then(() => {
                    setFlash("Ledger adjustment recorded.");
                    return load();
                  })
                  .catch((caught) => setError(messageOf(caught)));
              }}
            >
              <input value={adjustCurrency} onChange={(e) => setAdjustCurrency(e.target.value.toUpperCase())} className="h-11 rounded-xl border border-border bg-surface-2 px-3" />
              <input value={adjustAmount} onChange={(e) => setAdjustAmount(e.target.value)} className="h-11 rounded-xl border border-border bg-surface-2 px-3" />
              <input value={adjustNote} onChange={(e) => setAdjustNote(e.target.value)} placeholder="Note" className="h-11 rounded-xl border border-border bg-surface-2 px-3" />
              <button type="submit" className="h-11 rounded-xl bg-primary text-sm font-medium text-primary-fg">Post ledger entry</button>
            </form>
          </section>

          <section className="mt-4 rounded-2xl border border-border bg-surface p-4">
            <h2 className="font-display text-xl">Support tickets</h2>
            <ul className="mt-3 grid gap-2">
              {(finance?.tickets ?? []).length === 0 && <li className="text-sm text-muted">No support tickets.</li>}
              {(finance?.tickets ?? []).map((ticket) => (
                <li key={ticket.id}>
                  <button
                    type="button"
                    className="text-sm underline"
                    onClick={() => {
                      setTicketId(ticket.id);
                      void getSupportThread({ data: { ticketId: ticket.id } }).then(setThread);
                    }}
                  >
                    {ticket.subject}
                  </button>
                </li>
              ))}
            </ul>
            {ticketId && (
              <div className="mt-3">
                {thread.map((message) => (
                  <p key={message.id} className="text-sm">{message.author_name}: {message.body}</p>
                ))}
                <form
                  className="mt-2 flex gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void sendSupportReply({ data: { ticketId, body: reply } }).then(async () => {
                      setReply("");
                      setThread(await getSupportThread({ data: { ticketId } }));
                    });
                  }}
                >
                  <input value={reply} onChange={(e) => setReply(e.target.value)} className="h-11 flex-1 rounded-xl border border-border bg-surface-2 px-3" />
                  <button type="submit" className="h-11 rounded-xl bg-primary px-4 text-sm text-primary-fg">Reply</button>
                </form>
              </div>
            )}
          </section>

          <section className="mt-4 rounded-2xl border border-border bg-surface p-4">
            <h2 className="font-display text-xl">Wallet history</h2>
            <LedgerList rows={ledger} empty="No deposits or adjustments on this account yet." />
          </section>
        </>
      )}
    </PageFrame>
  );
}

export function AdminSignalsPage() {
  const [signals, setSignals] = useState<Signal[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [symbol, setSymbol] = useState("AAPL");
  const [side, setSide] = useState<Side>("buy");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void getAdminSignals()
      .then(setSignals)
      .catch((caught) => setError(messageOf(caught)));
  }, []);

  async function publish(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const rows = await postAdminSignal({ data: { symbol, side, conviction: "act", note } });
      setSignals(rows);
      setNote("");
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  }

  async function close(id: string) {
    setBusy(true);
    try {
      setSignals(await closeAdminSignal({ data: { id } }));
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageFrame title="Generate Signal" kicker="Desk signals">
      <p className="text-sm text-muted">Post a buy or sell signal. Customers can follow it on the demo or real wallet from the trading desk.</p>
      <form onSubmit={(event) => void publish(event)} className="mt-4 grid gap-2 rounded-2xl border border-border bg-surface p-4 sm:grid-cols-[1fr_auto_1fr_auto]">
        <input
          value={symbol}
          onChange={(event) => setSymbol(event.target.value.toUpperCase())}
          className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary"
          aria-label="Signal symbol"
        />
        <button type="button" onClick={() => setSide((current) => (current === "buy" ? "sell" : "buy"))} className="h-11 rounded-xl border border-border px-3 text-sm">
          {side === "buy" ? "Buy" : "Sell"}
        </button>
        <input
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Note"
          className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary"
        />
        <button type="submit" disabled={busy} className="h-11 rounded-xl bg-primary px-4 text-sm font-medium text-primary-fg disabled:opacity-40">
          Post signal
        </button>
      </form>
      {error && <p className="mt-3 text-sm text-down">{error}</p>}
      <ul className="mt-4 grid gap-2">
        {(signals ?? []).length === 0 && <li className="text-sm text-muted">{signals ? "No signals yet." : "Loading signals…"}</li>}
        {(signals ?? []).map((signal) => (
          <li key={signal.id} className="flex flex-col gap-2 rounded-xl border border-border bg-surface px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-medium">
                <span className={signal.side === "buy" ? "text-up" : "text-down"}>{signal.side === "buy" ? "Buy" : "Sell"}</span> {signal.symbol}
                <span className="ml-2 text-xs tracking-widest text-muted uppercase">{signal.status}</span>
              </p>
              <p className="text-sm text-muted">{signal.note || signal.name}</p>
            </div>
            {signal.status === "open" && (
              <button type="button" disabled={busy} onClick={() => void close(signal.id)} className="h-11 rounded-xl border border-border px-3 text-sm text-muted">
                Close
              </button>
            )}
          </li>
        ))}
      </ul>
    </PageFrame>
  );
}

export function AdminSettingsPage() {
  const [profile, setProfile] = useState<AdminProfile | null>(null);
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    void getViewer().then(setViewer).catch(() => setViewer(null));
    void getAdminSettings()
      .then(setProfile)
      .catch((caught) => setError(messageOf(caught)));
  }, []);

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(code);
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      setCopied(null);
    }
  }

  async function saveWallet(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const fd = new FormData(event.currentTarget);
    setError(null);
    try {
      await updateReferrerCode({
        data: {
          id,
          walletAddress: String(fd.get("walletAddress") ?? ""),
          walletType: String(fd.get("walletType") ?? ""),
        },
      });
      setFlash("Referral wallet details saved.");
      setProfile(await getAdminSettings());
    } catch (caught) {
      setError(messageOf(caught));
    }
  }

  const technician = viewer?.role === "technician";

  return (
    <PageFrame title="Settings" kicker={technician ? "TwinkleTechnician account" : "Admin account"}>
      {error && <p className="text-sm text-down">{error}</p>}
      {flash && <p className="text-sm text-up">{flash}</p>}
      {!profile ? (
        <p className="text-sm text-muted">Loading settings…</p>
      ) : (
        <>
          <section className="rounded-2xl border border-border bg-surface p-4">
            <h2 className="font-display text-xl">Profile</h2>
            <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
              <Detail label="Name" value={profile.name} />
              <Detail label="Email" value={profile.email} />
              <Detail label="Username" value={profile.username ? `@${profile.username}` : "—"} />
              <Detail label="Phone" value={profile.phone || "—"} />
            </dl>
          </section>
          {technician ? (
            <section className="mt-4 rounded-2xl border border-border bg-surface p-4">
              <h2 className="font-display text-xl">Admin referrer codes</h2>
              <p className="mt-1 text-sm text-muted">Referrer codes belong to Admins. Open Manage Admins to view or change each Admin’s codes.</p>
              <Link to="/admin/admins" className="mt-3 inline-flex h-11 items-center rounded-xl bg-primary px-4 text-sm font-medium text-primary-fg">
                Manage Admins
              </Link>
            </section>
          ) : (
            <section className="mt-4 rounded-2xl border border-border bg-surface p-4">
              <h2 className="font-display text-xl">Your Admin referrer codes</h2>
              <p className="mt-1 text-sm text-muted">Customers must enter one of these Admin codes when they register. Only those Customers appear in My Customers. Customers do not receive a referrer code of their own.</p>
              {profile.referrerCodes.length === 0 ? (
                <p className="mt-3 text-sm text-muted">No Admin referrer code is assigned yet.</p>
              ) : (
                <ul className="mt-3 grid gap-3">
                  {profile.referrerCodes.map((row) => (
                    <li key={row.id} className="rounded-xl border border-border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium tracking-wide">{row.code}</span>
                        <button type="button" onClick={() => void copy(row.code)} className="inline-flex h-11 items-center gap-2 rounded-xl border border-border px-3 text-sm">
                          <Copy className="size-4" />
                          {copied === row.code ? "Copied" : "Copy"}
                        </button>
                      </div>
                      <form onSubmit={(event) => void saveWallet(event, row.id)} className="mt-3 grid gap-2 sm:grid-cols-2">
                        <input
                          name="walletAddress"
                          defaultValue={row.walletAddress ?? ""}
                          placeholder="Funding wallet address"
                          className="h-11 rounded-xl border border-border bg-surface-2 px-3 text-sm outline-none focus:border-primary"
                        />
                        <input
                          name="walletType"
                          defaultValue={row.walletType ?? ""}
                          placeholder="Wallet type (e.g. USDT)"
                          className="h-11 rounded-xl border border-border bg-surface-2 px-3 text-sm outline-none focus:border-primary"
                        />
                        <button type="submit" className="h-11 rounded-xl bg-primary text-sm font-medium text-primary-fg sm:col-span-2">
                          Save wallet details
                        </button>
                      </form>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </>
      )}
    </PageFrame>
  );
}

export function AdminActivityPage() {
  const [rows, setRows] = useState<WalletLedgerRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [viewer, setViewer] = useState<Viewer | null>(null);

  useEffect(() => {
    void getViewer().then(setViewer).catch(() => setViewer(null));
    void getAdminActivity()
      .then(setRows)
      .catch((caught) => setError(messageOf(caught)));
  }, []);

  return (
    <PageFrame title="Customer Activity" kicker="Wallet ledger">
      <p className="text-sm text-muted">
        {viewer?.role === "technician"
          ? "Deposits and Real wallet adjustments for every Customer."
          : "Deposits and Real wallet adjustments for Customers who used your Admin referrer code."}
      </p>
      {error && <p className="mt-3 text-sm text-down">{error}</p>}
      {!rows ? <p className="mt-4 text-sm text-muted">Loading activity…</p> : <LedgerList rows={rows} empty="No wallet activity yet." linked />}
    </PageFrame>
  );
}

function PageFrame({ title, kicker, children }: { title: string; kicker?: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-4 py-5 sm:px-6">
      {kicker && <p className="text-xs font-medium tracking-widest text-primary uppercase">{kicker}</p>}
      <h1 className="font-display text-3xl">{title}</h1>
      {children}
    </main>
  );
}

function StatCard({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 font-display text-2xl tabular-nums">{value}</p>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function LedgerList({ rows, empty, linked = false }: { rows: WalletLedgerRow[]; empty: string; linked?: boolean }) {
  if (rows.length === 0) return <p className="mt-3 text-sm text-muted">{empty}</p>;
  return (
    <ul className="mt-3 divide-y divide-border">
      {rows.map((row) => (
        <li key={row.id} className="flex items-start justify-between gap-3 py-3 text-sm">
          <div>
            {linked ? (
              <Link to="/admin/clients/$clientId" params={{ clientId: row.clientId }} className="font-medium">
                {row.clientName}
              </Link>
            ) : (
              <p className="font-medium">{row.note || (row.amount >= 0 ? "Credit" : "Debit")}</p>
            )}
            <p className="text-xs text-muted">
              {when(row.createdAt)}
              {row.actorName ? ` · ${row.actorName}` : ""}
              {linked && row.note ? ` · ${row.note}` : ""}
            </p>
          </div>
          <span className={`tabular-nums ${row.amount >= 0 ? "text-up" : "text-down"}`}>
            {row.amount >= 0 ? "+" : "−"}
            <WalletAmount amount={Math.abs(row.amount)} kind="real" />
          </span>
        </li>
      ))}
    </ul>
  );
}

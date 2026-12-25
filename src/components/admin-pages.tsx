import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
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
import { money, when } from "@/components/admin-shell";
import type { WalletAction } from "@/lib/admin-wallet";

function messageOf(error: unknown) {
  return error instanceof Error && error.message ? error.message : "Something went wrong.";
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

  return (
    <PageFrame title="Overview" kicker="Admin desk">
      <p className="text-sm text-muted">
        Signed in as {data.name}.{" "}
        {data.scope === "technician"
          ? "You can open every Admin and every client wallet from Client Accounts."
          : "Clients who register with your referrer code appear under My Client Account."}
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Clients" value={String(data.clientCount)} />
        <StatCard label="Real wallet total" value={money(data.realTotal)} />
        <StatCard label="Demo wallet total" value={money(data.demoTotal)} />
        <StatCard label="Open signals" value={String(data.openSignals)} />
      </div>

      <section className="mt-5 rounded-2xl border border-border bg-surface p-4">
        <h2 className="font-display text-xl">Referrer codes</h2>
        {data.referrerCodes.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No referrer code is assigned yet.</p>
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

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-border bg-surface p-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-xl">Recent clients</h2>
            <Link to="/admin/clients" className="text-sm text-primary">
              View all
            </Link>
          </div>
          {data.recentClients.length === 0 ? (
            <p className="mt-3 text-sm text-muted">No one has registered with your code yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {data.recentClients.map((client) => (
                <li key={client.id}>
                  <Link to="/admin/clients/$clientId" params={{ clientId: client.id }} className="flex items-center justify-between gap-3 py-3">
                    <span>
                      <span className="block font-medium">{client.name}</span>
                      <span className="text-xs text-muted">{client.email || client.code}</span>
                    </span>
                    <span className="tabular-nums text-sm">{money(client.realCash)}</span>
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
        <Link to="/admin/clients" className="inline-flex h-11 items-center rounded-xl bg-primary px-4 text-sm font-medium text-primary-fg">
          My Client Account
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

export function AdminClientsPage() {
  const [clients, setClients] = useState<ReferredClient[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    void getReferredClientList()
      .then(setClients)
      .catch((caught) => setError(messageOf(caught)));
  }, []);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!clients) return [];
    if (!q) return clients;
    return clients.filter((client) =>
      [client.name, client.email, client.username, client.code, client.referrerCode, client.adminName]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q)),
    );
  }, [clients, query]);

  return (
    <PageFrame title="My Client Account" kicker="Referred users">
      <p className="text-sm text-muted">Open a client to manage their Real wallet. Admins only see users who registered with their own referrer code. TwinkleTechnician sees every client.</p>
      <input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search name, email, or code"
        className="mt-4 h-11 w-full rounded-xl border border-border bg-surface px-3 outline-none placeholder:text-muted focus:border-primary sm:max-w-sm"
      />
      {error && <p className="mt-3 text-sm text-down">{error}</p>}
      {!clients ? (
        <p className="mt-4 text-sm text-muted">Loading clients…</p>
      ) : visible.length === 0 ? (
        <p className="mt-4 text-sm text-muted">{query ? "No matching clients." : "No clients have used your referrer code yet."}</p>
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
                    {client.referrerCode ? ` · ${client.referrerCode}` : ""}
                    {client.adminName ? ` · ${client.adminName}` : ""}
                  </span>
                </span>
                <span className="text-sm tabular-nums">
                  Real {money(client.realCash)}
                  <span className="text-muted"> · Demo {money(client.demoCash)}</span>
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
  const [client, setClient] = useState<ReferredClient | null>(null);
  const [ledger, setLedger] = useState<WalletLedgerRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [action, setAction] = useState<WalletAction>("credit");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const next = await getReferredClientDetail({ data: { clientId } });
    setClient(next.client);
    setLedger(next.ledger);
  }

  useEffect(() => {
    void load().catch((caught) => setError(messageOf(caught)));
  }, [clientId]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setFlash(null);
    try {
      const result = await manageReferredWallet({
        data: { clientId, action, amount: Number(amount), note, wallet: "real" },
      });
      setClient(result.client);
      setLedger(result.ledger);
      setFlash(result.message);
      setAmount("");
      setNote("");
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageFrame title={client?.name ?? "Client"} kicker="My Client Account">
      <Link to="/admin/clients" className="text-sm text-primary">
        ← Back to My Client Account
      </Link>
      {error && <p className="mt-3 text-sm text-down">{error}</p>}
      {flash && <p className="mt-3 text-sm text-up">{flash}</p>}
      {!client ? (
        <p className="mt-4 text-sm text-muted">Loading client…</p>
      ) : (
        <>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Real wallet" value={money(client.realCash)} />
            <StatCard label="Demo wallet" value={money(client.demoCash)} />
            <StatCard label="Account" value={client.code} />
            <StatCard label="Status" value={client.status === "restricted" ? "Restricted" : "Active"} />
          </dl>
          <section className="mt-4 rounded-2xl border border-border bg-surface p-4">
            <h2 className="font-display text-xl">Account details</h2>
            <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
              <Detail label="Email" value={client.email || "—"} />
              <Detail label="Username" value={client.username ? `@${client.username}` : "—"} />
              <Detail label="Referrer code" value={client.referrerCode || "—"} />
              <Detail label="Linked Admin" value={client.adminName || "Unassigned"} />
              <Detail label="Joined" value={when(client.createdAt)} />
            </dl>
          </section>
          <section className="mt-4 rounded-2xl border border-border bg-surface p-4">
            <h2 className="font-display text-xl">Manage Real wallet</h2>
            <p className="mt-1 text-sm text-muted">Credit, debit, or set this client’s live Real balance. The wallet cannot go below zero.</p>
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
                Amount (USD)
                <input
                  inputMode="decimal"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  className="h-11 rounded-xl border border-border bg-surface-2 px-3 text-sm text-fg outline-none focus:border-primary"
                  required
                />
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
      <p className="text-sm text-muted">Post a buy or sell signal. Clients can follow it on the demo or real wallet from the trading desk.</p>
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
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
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

  return (
    <PageFrame title="Settings" kicker="Admin account">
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
          <section className="mt-4 rounded-2xl border border-border bg-surface p-4">
            <h2 className="font-display text-xl">Referrer codes</h2>
            <p className="mt-1 text-sm text-muted">Users must enter one of these codes when they register. Only those clients appear in My Client Account.</p>
            {profile.referrerCodes.length === 0 ? (
              <p className="mt-3 text-sm text-muted">No referrer code is assigned yet.</p>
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
        </>
      )}
    </PageFrame>
  );
}

export function AdminActivityPage() {
  const [rows, setRows] = useState<WalletLedgerRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void getAdminActivity()
      .then(setRows)
      .catch((caught) => setError(messageOf(caught)));
  }, []);

  return (
    <PageFrame title="Client Activity" kicker="Wallet ledger">
      <p className="text-sm text-muted">Deposits and Real wallet adjustments for clients who used your referrer code.</p>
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

function StatCard({ label, value }: { label: string; value: string }) {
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
            {money(Math.abs(row.amount))}
          </span>
        </li>
      ))}
    </ul>
  );
}

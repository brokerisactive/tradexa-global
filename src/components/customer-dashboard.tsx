import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  availableFunds,
  markPrice,
  totalBalance,
  totalEquity,
  verificationLabel,
  walletOpenPnl,
} from "@/lib/dashboard-math";
import { money, signedMoney, tone, useCustomerDashboard, when } from "@/lib/use-customer-dashboard";
import { WalletAmount } from "@/components/wallet-amount";
import { resetCustomerDemoBalance } from "@/lib/finance.functions";

function StatCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <article className="rounded-2xl border border-white/10 bg-[#161616] p-4">
      <p className="text-[11px] tracking-[0.16em] text-white/50 uppercase">{label}</p>
      <p className="mt-2 font-display text-2xl tabular-nums sm:text-3xl">{value}</p>
      {hint && <p className="mt-1 text-xs text-white/50">{hint}</p>}
    </article>
  );
}

export function CustomerDashboard() {
  const { data, quotes, error, loading, reload } = useCustomerDashboard();
  const [resetNote, setResetNote] = useState<string | null>(null);

  if (loading && !data) {
    return <p className="text-sm text-white/60">Loading your account…</p>;
  }
  if (error && !data) {
    return <p className="text-sm text-down">{error}</p>;
  }
  if (!data) return null;

  const equity = totalEquity(data.demo, data.real, data.positions, quotes);
  const balance = totalBalance(data.demo, data.real);
  const funds = availableFunds(data.demo, data.real);
  const badge = verificationLabel(data.emailVerified, data.accountStatus, data.verificationStatus);

  return (
    <div className="grid gap-5">
      <section className="rounded-[1.6rem] bg-[#1c1c1c] px-5 py-6 sm:px-7 sm:py-8">
        <p className="text-xs tracking-[0.22em] text-white/55 uppercase">Client Dashboard</p>
        <h1 className="mt-3 font-sans text-3xl font-semibold tracking-tight sm:text-5xl">
          Welcome to your account
        </h1>
        <p className="mt-3 max-w-xl text-sm text-white/60 sm:text-base">
          Manage your trading accounts and financial activity.
        </p>
      </section>

      <section className="grid gap-3 lg:grid-cols-3">
        <StatCard
          label="Total account balance"
          value={money(balance)}
          hint={
            <>
              Real wallet and Real accounts <WalletAmount amount={data.real.cash} kind="real" /> · Demo{" "}
              <WalletAmount amount={data.demo.cash} kind="demo" />
            </>
          }
        />
        <StatCard
          label="Total equity"
          value={money(equity)}
          hint="Real wallet and Real trading accounts, plus unrealized P&L. Demo is excluded."
        />
        <StatCard
          label="Available trading funds"
          value={money(funds)}
          hint="Real wallet and Real trading funds after working buy orders. Demo is excluded."
        />
      </section>

      <section className="rounded-2xl border border-white/10 bg-[#161616] p-4 sm:p-5">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[11px] tracking-[0.16em] text-white/50 uppercase">Open trading accounts</p>
            <h2 className="mt-1 font-display text-2xl">Demo and Real</h2>
          </div>
          <Link to="/dashboard/accounts" className="text-sm text-white/70 underline-offset-4 hover:underline">
            Trading accounts
          </Link>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {([data.demo, data.real] as const).map((wallet) => {
            const pnl = walletOpenPnl(wallet.kind, data.positions, quotes);
            return (
              <article key={wallet.kind} className="rounded-2xl border border-white/10 bg-black/40 p-4">
                <p className="text-xs tracking-[0.16em] text-white/50 uppercase">
                  {wallet.kind === "demo" ? "Demo account" : "Real wallet and accounts"}
                </p>
                <p className="mt-2 font-display text-2xl tabular-nums">
                  <WalletAmount amount={wallet.cash} kind={wallet.kind} />
                </p>
                <p className={`mt-1 text-sm tabular-nums ${tone(pnl)}`}>
                  Open P&L <WalletAmount amount={pnl} kind={wallet.kind} signed />
                </p>
                <p className="mt-1 text-xs text-white/50">
                  Available <WalletAmount amount={wallet.freeCash} kind={wallet.kind} />
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {wallet.kind === "real" ? (
                    <Link
                      to="/desk"
                      search={{ wallet: "real" }}
                      className="inline-flex h-11 items-center rounded-xl bg-white px-4 text-sm font-medium text-black"
                    >
                      Trade Real
                    </Link>
                  ) : null}
                  {wallet.kind === "demo" ? (
                    <>
                      <Link
                        to="/dashboard/signals"
                        className="inline-flex h-11 items-center rounded-xl border border-white/15 px-4 text-sm"
                      >
                        Trade Demo from signals
                      </Link>
                      <button
                        type="button"
                        className="inline-flex h-11 items-center rounded-xl border border-white/15 px-4 text-sm"
                        onClick={() => {
                          void resetCustomerDemoBalance()
                            .then(() => reload())
                            .then(() => setResetNote("Demo balance restored to the system starting amount."))
                            .catch((caught) => setResetNote(caught instanceof Error ? caught.message : "Could not reset Demo."));
                        }}
                      >
                        Reset demo balance
                      </button>
                    </>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
        {resetNote && <p className="mt-3 text-sm text-white/70">{resetNote}</p>}
      </section>

      <section className="rounded-2xl border border-white/10 bg-[#161616] p-4 sm:p-5">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[11px] tracking-[0.16em] text-white/50 uppercase">Active trading positions</p>
            <h2 className="mt-1 font-display text-2xl">Open positions</h2>
          </div>
        </div>
        {data.positions.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-white/15 px-4 py-6">
            <p className="text-sm text-white/60">No open positions yet.</p>
            <Link
              to="/desk"
              className="mt-3 inline-flex h-11 items-center rounded-xl bg-white px-4 text-sm font-medium text-black"
            >
              Open Trading Desk
            </Link>
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-white/10">
            {data.positions.map((holding) => {
              const last = quotes[holding.symbol]?.price ?? null;
              const mark = markPrice(holding.symbol, holding.avgPrice, quotes);
              const pnl = last == null ? null : holding.shares * (last - holding.avgPrice);
              return (
                <li key={`${holding.wallet}-${holding.symbol}`} className="grid gap-1 py-3 sm:grid-cols-[1fr_auto] sm:items-center">
                  <div>
                    <p className="text-sm font-medium">
                      {holding.symbol}
                      <span className="ml-2 text-xs tracking-widest text-white/45 uppercase">{holding.wallet}</span>
                    </p>
                    <p className="text-xs text-white/50">
                      Buy · {holding.shares.toLocaleString("en-US", { maximumFractionDigits: 4 })} · entry {money(holding.avgPrice)} · now {money(mark)}
                    </p>
                  </div>
                  <p className={`text-sm tabular-nums ${pnl == null ? "text-white/50" : tone(pnl)}`}>
                    {pnl == null ? "—" : signedMoney(pnl)}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-white/10 bg-[#161616] p-4 sm:p-5">
        <p className="text-[11px] tracking-[0.16em] text-white/50 uppercase">Demo trading history</p>
        <h2 className="mt-1 font-display text-2xl">Demo trades</h2>
        {(data.demoTrades ?? []).length === 0 ? (
          <p className="mt-4 text-sm text-white/60">No Demo trades yet. Follow a signal on Demo to practice.</p>
        ) : (
          <ul className="mt-4 divide-y divide-white/10">
            {(data.demoTrades ?? []).slice(0, 8).map((row) => (
              <li key={row.id} className="flex items-start justify-between gap-3 py-3 text-sm">
                <div>
                  <p className="font-medium">
                    {row.side} {row.symbol}
                  </p>
                  <p className="text-xs text-white/50">
                    Demo · {row.qty} @ {money(row.price)} · {when(row.createdAt)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="grid gap-3 lg:grid-cols-2">
        <article className="rounded-2xl border border-white/10 bg-[#161616] p-4 sm:p-5">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-[11px] tracking-[0.16em] text-white/50 uppercase">Recent deposits and withdrawals</p>
              <h2 className="mt-1 font-display text-2xl">Cash activity</h2>
            </div>
            <Link to="/dashboard/transactions" className="text-sm text-white/70 underline-offset-4 hover:underline">
              View all
            </Link>
          </div>
          {data.movements.length === 0 ? (
            <p className="mt-4 text-sm text-white/60">No deposits or withdrawals yet.</p>
          ) : (
            <ul className="mt-4 divide-y divide-white/10">
              {data.movements.slice(0, 5).map((row) => (
                <li key={row.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <div>
                    <p className="font-medium capitalize">{row.kind}</p>
                    <p className="text-xs text-white/50">
                      {row.wallet} · {row.status} · {when(row.createdAt)}
                    </p>
                  </div>
                  <p className="tabular-nums">
                    <WalletAmount amount={row.amount} kind={row.wallet} />
                  </p>
                </li>
              ))}
            </ul>
          )}
        </article>

        <article className="rounded-2xl border border-white/10 bg-[#161616] p-4 sm:p-5">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-[11px] tracking-[0.16em] text-white/50 uppercase">Signal notifications</p>
              <h2 className="mt-1 font-display text-2xl">Desk signals</h2>
            </div>
            <Link to="/dashboard/signals" className="text-sm text-white/70 underline-offset-4 hover:underline">
              View all
            </Link>
          </div>
          {data.signals.length === 0 ? (
            <p className="mt-4 text-sm text-white/60">No signals are available for your account right now.</p>
          ) : (
            <ul className="mt-4 divide-y divide-white/10">
              {data.signals.slice(0, 4).map((signal) => (
                <li key={signal.id} className="py-3">
                  <p className="text-sm font-medium">
                    <span className={signal.side === "buy" ? "text-up" : "text-down"}>
                      {signal.side === "buy" ? "Buy" : "Sell"}
                    </span>{" "}
                    {signal.symbol}
                  </p>
                  <p className="text-xs text-white/50">{signal.note || signal.name}</p>
                </li>
              ))}
            </ul>
          )}
          <Link
            to="/dashboard/signals"
            className="mt-4 inline-flex h-11 items-center rounded-xl border border-white/15 px-4 text-sm"
          >
            View and follow signals
          </Link>
        </article>
      </section>

      <section className="rounded-2xl border border-white/10 bg-[#161616] p-4 sm:p-5">
        <p className="text-[11px] tracking-[0.16em] text-white/50 uppercase">Account verification status</p>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-2xl">{badge}</h2>
            <p className="mt-1 text-sm text-white/60">
              Email {data.emailVerified ? "verified" : "not verified"} · Account {data.accountStatus} · {data.accountCode}
            </p>
          </div>
          <Link
            to="/dashboard/settings"
            className="inline-flex h-11 items-center rounded-xl border border-white/15 px-4 text-sm"
          >
            Account settings
          </Link>
        </div>
      </section>
    </div>
  );
}

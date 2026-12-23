import { Link } from "@tanstack/react-router";
import { walletOpenPnl } from "@/lib/dashboard-math";
import { money, signedMoney, tone, useCustomerDashboard } from "@/lib/use-customer-dashboard";

export function CustomerAccounts() {
  const { data, quotes, error, loading } = useCustomerDashboard();

  if (loading && !data) return <p className="text-sm text-white/60">Loading trading accounts…</p>;
  if (error && !data) return <p className="text-sm text-down">{error}</p>;
  if (!data) return null;

  return (
    <div className="grid gap-5">
      <section className="rounded-[1.6rem] bg-[#1c1c1c] px-5 py-6">
        <p className="text-xs tracking-[0.22em] text-white/55 uppercase">Trading Accounts</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">Demo and Real</h1>
        <p className="mt-2 text-sm text-white/60">
          Live wallet balances for {data.accountCode}. Open the Trading Desk to place orders.
        </p>
      </section>
      <div className="grid gap-3 lg:grid-cols-2">
        {([data.demo, data.real] as const).map((wallet) => {
          const pnl = walletOpenPnl(wallet.kind, data.positions, quotes);
          return (
            <article key={wallet.kind} className="rounded-2xl border border-white/10 bg-[#161616] p-5">
              <p className="text-xs tracking-[0.16em] text-white/50 uppercase">
                {wallet.kind === "demo" ? "Demo account" : "Real account"}
              </p>
              <p className="mt-2 font-display text-3xl tabular-nums">{money(wallet.cash)}</p>
              <p className={`mt-1 text-sm tabular-nums ${tone(pnl)}`}>Open P&L {signedMoney(pnl)}</p>
              <p className="mt-1 text-xs text-white/50">Available {money(wallet.freeCash)}</p>
              <Link
                to="/desk"
                search={{ wallet: wallet.kind }}
                className="mt-4 inline-flex h-11 items-center rounded-xl bg-white px-4 text-sm font-medium text-black"
              >
                Trade {wallet.kind}
              </Link>
            </article>
          );
        })}
      </div>
    </div>
  );
}

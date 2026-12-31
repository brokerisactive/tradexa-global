import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { submitOrder } from "@/lib/orders.functions";
import { followSignalTrade, getWalletHome } from "@/lib/finance.functions";
import { useCustomerDashboard } from "@/lib/use-customer-dashboard";

export function CustomerSignals() {
  const { data, error, loading, reload } = useCustomerDashboard();
  const [accounts, setAccounts] = useState<Array<{ id: string; login: string; kind: string; currency: string; balance: number }>>([]);
  const [accountId, setAccountId] = useState("");
  const [qty, setQty] = useState("1");
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    void getWalletHome().then((home) => {
      setAccounts(home.accounts);
      if (home.accounts[0]) setAccountId(home.accounts[0].id);
    });
  }, []);

  const selected = accounts.find((account) => account.id === accountId);
  const wallet = selected?.kind === "demo" ? "demo" : "real";

  async function follow(symbol: string, side: "buy" | "sell") {
    if (!data) return;
    setBusy(symbol);
    setNote(null);
    try {
      if (wallet === "demo") {
        const result = await submitOrder({
          data: {
            clientId: data.clientId,
            wallet,
            symbol,
            side,
            orderType: "market",
            qty: Number(qty) || 1,
            limitPrice: null,
          },
        });
        setNote(result.message ?? result.reason ?? "Trade sent from the signal.");
      } else {
        const result = await followSignalTrade({
          data: { accountId, symbol, side, qty: Number(qty) || 1 },
        });
        setNote(result.message);
      }
      await reload();
    } catch (caught) {
      setNote(caught instanceof Error ? caught.message : "Could not place that trade.");
    } finally {
      setBusy(null);
    }
  }

  if (loading && !data) return <p className="text-sm text-white/60">Loading signals…</p>;
  if (error && !data) return <p className="text-sm text-down">{error}</p>;
  if (!data) return null;

  return (
    <div className="grid gap-5">
      <section className="rounded-[1.6rem] bg-[#1c1c1c] px-5 py-6">
        <p className="text-xs tracking-[0.22em] text-white/55 uppercase">Forex Signals</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">Trade from a signal</h1>
        <p className="mt-2 text-sm text-white/60">Choose an eligible trading account and lot size, then place the trade. Real and Standard trades use that account’s currency balance. Demo stays on the Demo book.</p>
        {selected && selected.kind !== "demo" && (
          <p className="mt-2 text-sm text-white/60">
            Selected account balance uses {selected.currency}. Fund it from My Wallet before trading.
          </p>
        )}
      </section>

      <div className="grid gap-2 sm:grid-cols-3">
        <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className="h-11 rounded-xl border border-white/15 bg-black px-3">
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>{account.login} · {account.kind} · {account.currency}</option>
          ))}
        </select>
        <input value={qty} onChange={(e) => setQty(e.target.value)} className="h-11 rounded-xl border border-white/15 bg-black px-3" aria-label="Lot size" />
        <Link to="/desk" search={{ wallet }} className="inline-flex h-11 items-center justify-center rounded-xl border border-white/15 px-4 text-sm">
          Open Trading Desk
        </Link>
      </div>
      {note && <p className="text-sm text-white/70">{note}</p>}

      <section className="rounded-2xl border border-white/10 bg-[#161616] p-4 sm:p-5">
        {data.signals.length === 0 ? (
          <p className="text-sm text-white/60">No signals are available for your account right now.</p>
        ) : (
          <ul className="grid gap-3">
            {data.signals.map((signal) => (
              <li key={signal.id} className="flex flex-col gap-3 rounded-2xl border border-white/10 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-medium">
                    <span className={signal.side === "buy" ? "text-up" : "text-down"}>
                      {signal.side === "buy" ? "Buy" : "Sell"}
                    </span>{" "}
                    {signal.symbol}
                  </p>
                  <p className="mt-1 text-sm text-white/55">{signal.note || signal.name}</p>
                </div>
                <button
                  type="button"
                  disabled={busy === signal.symbol}
                  onClick={() => void follow(signal.symbol, signal.side)}
                  className="h-11 rounded-xl bg-white px-4 text-sm font-medium text-black disabled:opacity-40"
                >
                  {busy === signal.symbol ? "Sending…" : "Place trade"}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

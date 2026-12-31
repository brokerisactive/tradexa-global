import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { followSignalTrade, getWalletHome } from "@/lib/finance.functions";
import { useCustomerDashboard } from "@/lib/use-customer-dashboard";
import { clientFacingTradingAccounts } from "@/lib/demo-isolation";

export function CustomerSignals() {
  const { data, error, loading, reload } = useCustomerDashboard();
  const [accounts, setAccounts] = useState<Array<{ id: string; login: string; kind: string; currency: string; balance: number }>>([]);
  const [wallet, setWallet] = useState<"demo" | "real">("real");
  const [accountId, setAccountId] = useState("");
  const [qty, setQty] = useState("1");
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    void getWalletHome().then((home) => {
      const live = clientFacingTradingAccounts(home.accounts);
      setAccounts(live);
      if (live[0]) setAccountId(live[0].id);
    });
  }, []);

  const selected = accounts.find((account) => account.id === accountId);

  async function follow(symbol: string, side: "buy" | "sell") {
    if (!data) return;
    setBusy(symbol);
    setNote(null);
    try {
      const result = await followSignalTrade({
        data: {
          wallet,
          accountId: wallet === "real" ? accountId : undefined,
          symbol,
          side,
          qty: Number(qty) || 1,
        },
      });
      setNote(result.message ?? "Trade sent from the signal.");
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
        <p className="mt-2 text-sm text-white/60">
          Choose Demo or Real, then place the trade. Demo stays on the Demo book and appears on the Dashboard. Real uses a Real or Standard trading account.
        </p>
        {wallet === "real" && selected && (
          <p className="mt-2 text-sm text-white/60">
            Selected account balance uses {selected.currency}. Fund it from My Wallet before trading.
          </p>
        )}
      </section>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <select
          value={wallet}
          onChange={(e) => setWallet(e.target.value === "demo" ? "demo" : "real")}
          className="h-11 rounded-xl border border-white/15 bg-black px-3"
          aria-label="Signal trade account"
        >
          <option value="real">Real</option>
          <option value="demo">Demo</option>
        </select>
        {wallet === "real" && (
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className="h-11 rounded-xl border border-white/15 bg-black px-3">
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>{account.login} · {account.kind} · {account.currency}</option>
            ))}
          </select>
        )}
        <input value={qty} onChange={(e) => setQty(e.target.value)} className="h-11 rounded-xl border border-white/15 bg-black px-3" aria-label="Lot size" />
        <Link to="/desk" search={{ wallet: "real" }} className="inline-flex h-11 items-center justify-center rounded-xl border border-white/15 px-4 text-sm">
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
                  disabled={busy === signal.symbol || (wallet === "real" && !accountId)}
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

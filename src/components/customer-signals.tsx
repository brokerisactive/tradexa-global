import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { submitOrder } from "@/lib/orders.functions";
import type { WalletKind } from "@/lib/orders.types";
import { useCustomerDashboard } from "@/lib/use-customer-dashboard";

export function CustomerSignals() {
  const { data, error, loading, reload } = useCustomerDashboard();
  const [wallet, setWallet] = useState<WalletKind>("demo");
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function follow(symbol: string, side: "buy" | "sell") {
    if (!data) return;
    setBusy(symbol);
    setNote(null);
    try {
      const result = await submitOrder({
        data: {
          clientId: data.clientId,
          wallet,
          symbol,
          side,
          orderType: "market",
          qty: 1,
          limitPrice: null,
        },
      });
      setNote(result.message ?? result.reason ?? "Signal sent to the desk.");
      await reload();
    } catch (caught) {
      setNote(caught instanceof Error ? caught.message : "Could not follow that signal.");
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
        <p className="text-xs tracking-[0.22em] text-white/55 uppercase">Signals</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">Signal notifications</h1>
        <p className="mt-2 text-sm text-white/60">
          Open signals available to your account, based on desk and referrer rules.
        </p>
      </section>

      <div className="flex flex-wrap gap-2">
        {(["demo", "real"] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            onClick={() => setWallet(kind)}
            className={`h-11 rounded-xl px-4 text-sm ${
              wallet === kind ? "bg-white text-black" : "border border-white/15 text-white/70"
            }`}
          >
            Follow on {kind}
          </button>
        ))}
        <Link to="/desk" search={{ wallet }} className="inline-flex h-11 items-center rounded-xl border border-white/15 px-4 text-sm">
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
                    <span className="ml-2 text-xs tracking-widest text-white/45 uppercase">{signal.conviction}</span>
                  </p>
                  <p className="mt-1 text-sm text-white/55">{signal.note || signal.name}</p>
                  <p className="mt-1 text-xs text-white/40">{signal.authorName}</p>
                </div>
                <button
                  type="button"
                  disabled={busy === signal.symbol}
                  onClick={() => void follow(signal.symbol, signal.side)}
                  className="h-11 rounded-xl bg-white px-4 text-sm font-medium text-black disabled:opacity-40"
                >
                  {busy === signal.symbol ? "Sending…" : `Follow on ${wallet}`}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

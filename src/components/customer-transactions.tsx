import { useEffect, useState } from "react";
import { getFinanceHistory } from "@/lib/finance.functions";
import { formatMoney } from "@/lib/currency";

export function CustomerTransactions() {
  const [category, setCategory] = useState("");
  const [data, setData] = useState<Awaited<ReturnType<typeof getFinanceHistory>> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void getFinanceHistory({ data: { category: category || null } })
      .then(setData)
      .catch((caught) => setError(caught instanceof Error ? caught.message : "Could not load history."));
  }, [category]);

  if (error) return <p className="text-sm text-down">{error}</p>;
  if (!data) return <p className="text-sm text-white/60">Loading transactions…</p>;

  return (
    <div className="grid gap-5">
      <section className="rounded-[1.6rem] bg-[#1c1c1c] px-5 py-6">
        <p className="text-xs tracking-[0.22em] text-white/55 uppercase">Transactions</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">Financial and trading history</h1>
      </section>
      <section className="rounded-2xl border border-white/10 bg-[#161616] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-2xl font-semibold">Financial History</h2>
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="h-11 rounded-xl border border-white/15 bg-black px-3 text-sm">
            <option value="">All categories</option>
            {["Deposit", "Transfer to MT5", "Transfer from MT5", "Withdrawal", "Refund", "Adjustment", "Currency conversion", "Customer wallet transfer"].map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </div>
        {data.ledger.length === 0 ? (
          <p className="mt-3 text-sm text-white/60">No ledger entries yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-white/10">
            {data.ledger.map((row) => (
              <li key={row.id} className="flex items-start justify-between gap-3 py-3 text-sm">
                <div>
                  <p className="font-medium">{row.category}</p>
                  <p className="text-xs text-white/50">{row.ref} · {row.status} · {new Date(row.createdAt).toLocaleString()}</p>
                  {row.note && <p className="text-xs text-white/45">{row.note}</p>}
                </div>
                <span className="tabular-nums">{formatMoney(row.amount, row.currency)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="rounded-2xl border border-white/10 bg-[#161616] p-4 sm:p-5">
        <h2 className="text-2xl font-semibold">Trading History</h2>
        {data.trades.length === 0 ? (
          <p className="mt-3 text-sm text-white/60">No completed trades yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-white/10">
            {data.trades.map((row) => (
              <li key={row.id} className="flex items-start justify-between gap-3 py-3 text-sm">
                <div>
                  <p className="font-medium">{row.side} {row.symbol}</p>
                  <p className="text-xs text-white/50">{row.wallet === "demo" ? "Demo" : "Real"} · {row.qty} @ {row.price} · {new Date(row.createdAt).toLocaleString()}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

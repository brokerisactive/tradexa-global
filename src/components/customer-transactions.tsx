import { money, useCustomerDashboard, when } from "@/lib/use-customer-dashboard";

export function CustomerTransactions() {
  const { data, error, loading } = useCustomerDashboard();

  if (loading && !data) return <p className="text-sm text-white/60">Loading transactions…</p>;
  if (error && !data) return <p className="text-sm text-down">{error}</p>;
  if (!data) return null;

  return (
    <div className="grid gap-5">
      <section className="rounded-[1.6rem] bg-[#1c1c1c] px-5 py-6">
        <p className="text-xs tracking-[0.22em] text-white/55 uppercase">Transactions</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">Deposits and withdrawals</h1>
        <p className="mt-2 text-sm text-white/60">
          Real wallet {money(data.real.cash)} · Demo wallet {money(data.demo.cash)}
        </p>
      </section>
      <section className="rounded-2xl border border-white/10 bg-[#161616] p-4 sm:p-5">
        {data.movements.length === 0 ? (
          <p className="text-sm text-white/60">No deposits or withdrawals yet.</p>
        ) : (
          <ul className="divide-y divide-white/10">
            {data.movements.map((row) => (
              <li key={row.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <p className="font-medium capitalize">{row.kind}</p>
                  <p className="text-xs text-white/50">
                    {row.wallet} · {row.status} · {when(row.createdAt)}
                  </p>
                </div>
                <p className="tabular-nums">{money(row.amount)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

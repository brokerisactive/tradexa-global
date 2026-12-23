import { useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { withdrawAccount } from "@/lib/orders.functions";
import { money, useCustomerDashboard } from "@/lib/use-customer-dashboard";

export function CustomerWithdraw() {
  const { data, error, loading, reload } = useCustomerDashboard();
  const [amount, setAmount] = useState("100");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function withdraw(event: FormEvent) {
    event.preventDefault();
    if (!data) return;
    setBusy(true);
    setNote(null);
    try {
      const result = await withdrawAccount({
        data: { clientId: data.clientId, amount: Number(amount) },
      });
      setNote(result.message ?? result.reason ?? "Wallet updated.");
      await reload();
    } catch (caught) {
      setNote(caught instanceof Error ? caught.message : "Could not withdraw from the real wallet.");
    } finally {
      setBusy(false);
    }
  }

  if (loading && !data) return <p className="text-sm text-white/60">Loading withdrawal form…</p>;
  if (error && !data) return <p className="text-sm text-down">{error}</p>;
  if (!data) return null;

  return (
    <div className="grid gap-5">
      <section className="rounded-[1.6rem] bg-[#1c1c1c] px-5 py-6">
        <p className="text-xs tracking-[0.22em] text-white/55 uppercase">Withdraw Funds</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">Withdraw from real</h1>
        <p className="mt-2 text-sm text-white/60">Available {money(data.real.freeCash)}</p>
      </section>
      <section className="rounded-2xl border border-white/10 bg-[#161616] p-4 sm:p-5">
        <p className="text-sm text-white/55">Simulated withdrawal from the real wallet. Demo cash stays separate.</p>
        <form onSubmit={(event) => void withdraw(event)} className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end">
          <label className="grid gap-1 text-xs text-white/55">
            Amount
            <input
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              className="h-11 w-40 rounded-xl border border-white/15 bg-black px-3 text-white outline-none"
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="h-11 rounded-xl bg-white px-4 text-sm font-medium text-black disabled:opacity-40"
          >
            {busy ? "Withdrawing…" : "Withdraw funds"}
          </button>
        </form>
        {note && <p className="mt-3 text-sm text-white/70">{note}</p>}
        <Link to="/dashboard/transactions" className="mt-4 inline-flex text-sm text-white/70 underline-offset-4 hover:underline">
          View transactions
        </Link>
      </section>
    </div>
  );
}

import { useEffect, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { getWalletHome, startWithdrawal } from "@/lib/finance.functions";

export function CustomerWithdraw() {
  const [currency, setCurrency] = useState("USD");
  const [amount, setAmount] = useState("50");
  const [destination, setDestination] = useState("");
  const [currencies, setCurrencies] = useState<string[]>(["USD"]);
  const [gate, setGate] = useState<{ verification: string; account: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    void getWalletHome().then((home) => {
      setCurrencies(home.wallet.balances.map((row) => row.currency));
      setGate(home.gate);
    });
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setNote(null);
    try {
      const result = await startWithdrawal({ data: { currency, amount: Number(amount), destination, source: "real" } });
      setNote(`Withdrawal ${result.ref} is pending. Funds are locked until your Admin or TwinkleTechnician decides.`);
    } catch (caught) {
      setNote(caught instanceof Error ? caught.message : "Could not submit the withdrawal.");
    }
  }

  const locked = gate && (gate.verification !== "approved" || gate.account !== "active");

  return (
    <div className="grid gap-5">
      <section className="rounded-[1.6rem] bg-[#1c1c1c] px-5 py-6">
        <p className="text-xs tracking-[0.22em] text-white/55 uppercase">Withdraw Funds</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">Withdraw from wallet</h1>
        <p className="mt-2 text-sm text-white/60">
          Withdrawals come from the Real wallet only. Demo balances cannot be withdrawn. Withdrawals unlock only when verification is Approved and the account is Active.
        </p>
      </section>
      {locked && (
        <p className="rounded-2xl border border-white/10 bg-[#161616] p-4 text-sm text-white/70">
          Withdrawals are locked. Verification: {gate?.verification}. Account: {gate?.account}.
        </p>
      )}
      <form onSubmit={(event) => void submit(event)} className="grid gap-2 rounded-2xl border border-white/10 bg-[#161616] p-4">
        <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="h-11 rounded-xl border border-white/15 bg-black px-3">
          {currencies.map((item) => <option key={item}>{item}</option>)}
        </select>
        <input value={amount} onChange={(e) => setAmount(e.target.value)} className="h-11 rounded-xl border border-white/15 bg-black px-3" />
        <input value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="Payout destination details" className="h-11 rounded-xl border border-white/15 bg-black px-3" />
        <button type="submit" disabled={Boolean(locked)} className="h-11 rounded-xl bg-white text-sm font-medium text-black disabled:opacity-40">
          Request withdrawal
        </button>
      </form>
      <Link to="/dashboard/wallet" className="text-sm text-white/70 underline-offset-4 hover:underline">
        Open the transfer hub
      </Link>
      {note && <p className="text-sm text-white/70">{note}</p>}
    </div>
  );
}

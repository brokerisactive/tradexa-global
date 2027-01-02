import { useEffect, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { createTradingAccount, getWalletHome } from "@/lib/finance.functions";
import { WalletAmount } from "@/components/wallet-amount";
import { clientFacingTradingAccounts } from "@/lib/demo-isolation";

export function CustomerAccounts() {
  const [accounts, setAccounts] = useState<Awaited<ReturnType<typeof getWalletHome>>["accounts"]>([]);
  const [currencies, setCurrencies] = useState<string[]>(["USD", "EUR", "GBP"]);
  const [currency, setCurrency] = useState("USD");
  const [leverage, setLeverage] = useState("100");
  const [note, setNote] = useState<string | null>(null);

  async function reload() {
    const home = await getWalletHome();
    setAccounts(clientFacingTradingAccounts(home.accounts));
    setCurrencies(home.wallet.balances.map((row) => row.currency));
  }

  useEffect(() => {
    void reload();
  }, []);

  async function create(event: FormEvent) {
    event.preventDefault();
    try {
      const next = await createTradingAccount({ data: { kind: "real", leverage: Number(leverage), currency } });
      setAccounts(clientFacingTradingAccounts(next));
      setNote("Trading account created.");
    } catch (caught) {
      setNote(caught instanceof Error ? caught.message : "Could not create the account.");
    }
  }

  return (
    <div className="grid gap-5">
      <section className="rounded-[1.6rem] bg-[#1c1c1c] px-5 py-6">
        <p className="text-xs tracking-[0.22em] text-white/55 uppercase">Trading Accounts</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">MT5 trading accounts</h1>
        <p className="mt-2 text-sm text-white/60">Real accounts fund from My Wallet.</p>
      </section>
      <div className="grid gap-3 lg:grid-cols-2">
        {accounts.map((account) => (
          <article key={account.id} className="rounded-2xl border border-white/10 bg-[#161616] p-4">
            <p className="text-xs tracking-[0.16em] text-white/50 uppercase">{account.kind} · {account.login}</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums">
              <WalletAmount amount={account.balance} kind="real" currency={account.currency} />
            </p>
            <p className="mt-1 text-xs text-white/50">
              Equity <WalletAmount amount={account.equity} kind="real" currency={account.currency} /> · 1:{account.leverage}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link to="/dashboard/wallet" className="inline-flex h-11 items-center rounded-xl bg-white px-4 text-sm font-medium text-black">Fund from wallet</Link>
              <Link to="/desk" search={{ wallet: "real" }} className="inline-flex h-11 items-center rounded-xl border border-white/15 px-4 text-sm">
                Open Trading Desk
              </Link>
            </div>
          </article>
        ))}
      </div>
      <form onSubmit={(event) => void create(event)} className="grid gap-2 rounded-2xl border border-white/10 bg-[#161616] p-4 sm:grid-cols-3">
        <label className="grid gap-1 text-xs text-white/50">
          Currency
          <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="h-11 rounded-xl border border-white/15 bg-black px-3 text-sm text-white">
            {currencies.map((item) => <option key={item}>{item}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-white/50">
          Leverage
          <select value={leverage} onChange={(e) => setLeverage(e.target.value)} className="h-11 rounded-xl border border-white/15 bg-black px-3 text-sm text-white">
            <option value="50">1:50</option>
            <option value="100">1:100</option>
            <option value="200">1:200</option>
            <option value="500">1:500</option>
          </select>
        </label>
        <button type="submit" className="h-11 self-end rounded-xl bg-white text-sm font-medium text-black">Create account</button>
      </form>
      {note && <p className="text-sm text-white/70">{note}</p>}
    </div>
  );
}

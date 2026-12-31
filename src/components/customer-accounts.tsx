import { useEffect, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { createTradingAccount, getWalletHome, resetCustomerDemoBalance } from "@/lib/finance.functions";
import { WalletAmount } from "@/components/wallet-amount";
import { walletBookKind } from "@/lib/wallet-amount";

export function CustomerAccounts() {
  const [accounts, setAccounts] = useState<Awaited<ReturnType<typeof getWalletHome>>["accounts"]>([]);
  const [currencies, setCurrencies] = useState<string[]>(["USD", "EUR", "GBP"]);
  const [kind, setKind] = useState("real");
  const [currency, setCurrency] = useState("USD");
  const [leverage, setLeverage] = useState("100");
  const [note, setNote] = useState<string | null>(null);

  async function reload() {
    const home = await getWalletHome();
    setAccounts(home.accounts);
    setCurrencies(home.wallet.balances.map((row) => row.currency));
  }

  useEffect(() => {
    void reload();
  }, []);

  async function create(event: FormEvent) {
    event.preventDefault();
    try {
      setAccounts(await createTradingAccount({ data: { kind, leverage: Number(leverage), currency } }));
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
        <p className="mt-2 text-sm text-white/60">Real and Standard accounts fund from My Wallet. Demo accounts are system-funded with $100,000 virtual cash and stay separate from the Real wallet.</p>
      </section>
      <div className="grid gap-3 lg:grid-cols-2">
        {accounts.map((account) => (
          <article key={account.id} className="rounded-2xl border border-white/10 bg-[#161616] p-4">
            <p className="text-xs tracking-[0.16em] text-white/50 uppercase">{account.kind} · {account.login}</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums">
              <WalletAmount amount={account.balance} kind={walletBookKind(account.kind)} currency={account.currency} />
            </p>
            <p className="mt-1 text-xs text-white/50">
              Equity <WalletAmount amount={account.equity} kind={walletBookKind(account.kind)} currency={account.currency} /> · 1:{account.leverage}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {account.kind === "demo" ? (
                <button
                  type="button"
                  className="inline-flex h-11 items-center rounded-xl bg-white px-4 text-sm font-medium text-black"
                  onClick={() => {
                    void resetCustomerDemoBalance()
                      .then(() => reload())
                      .then(() => setNote("Demo balance restored to the system starting amount."))
                      .catch((caught) => setNote(caught instanceof Error ? caught.message : "Could not reset Demo."));
                  }}
                >
                  Reset demo balance
                </button>
              ) : (
                <Link to="/dashboard/wallet" className="inline-flex h-11 items-center rounded-xl bg-white px-4 text-sm font-medium text-black">Fund from wallet</Link>
              )}
              <Link to="/desk" search={{ wallet: account.kind === "demo" ? "demo" : "real" }} className="inline-flex h-11 items-center rounded-xl border border-white/15 px-4 text-sm">
                Open Trading Desk
              </Link>
            </div>
          </article>
        ))}
      </div>
      <form onSubmit={(event) => void create(event)} className="grid gap-2 rounded-2xl border border-white/10 bg-[#161616] p-4 sm:grid-cols-4">
        <select value={kind} onChange={(e) => setKind(e.target.value)} className="h-11 rounded-xl border border-white/15 bg-black px-3">
          <option value="real">Real</option>
          <option value="demo">Demo</option>
          <option value="standard">Standard</option>
        </select>
        <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="h-11 rounded-xl border border-white/15 bg-black px-3">
          {currencies.map((item) => <option key={item}>{item}</option>)}
        </select>
        <select value={leverage} onChange={(e) => setLeverage(e.target.value)} className="h-11 rounded-xl border border-white/15 bg-black px-3">
          <option>50</option>
          <option>100</option>
          <option>200</option>
          <option>500</option>
        </select>
        <button type="submit" className="h-11 rounded-xl bg-white text-sm font-medium text-black">Create account</button>
      </form>
      {note && <p className="text-sm text-white/70">{note}</p>}
    </div>
  );
}

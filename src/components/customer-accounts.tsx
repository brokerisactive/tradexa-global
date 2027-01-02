import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { createTradingAccount, getWalletHome } from "@/lib/finance.functions";
import { WalletAmount } from "@/components/wallet-amount";
import { clientFacingTradingAccounts } from "@/lib/demo-isolation";
import {
  insufficientOpeningDepositMessage,
  openingDepositExceedsAvailable,
  parseOpeningDeposit,
} from "@/lib/opening-deposit";

export function CustomerAccounts() {
  const [home, setHome] = useState<Awaited<ReturnType<typeof getWalletHome>> | null>(null);
  const [accounts, setAccounts] = useState<Awaited<ReturnType<typeof getWalletHome>>["accounts"]>([]);
  const [currencies, setCurrencies] = useState<string[]>(["USD", "EUR", "GBP"]);
  const [currency, setCurrency] = useState("USD");
  const [leverage, setLeverage] = useState("100");
  const [openingDeposit, setOpeningDeposit] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const inFlight = useRef(false);

  const available = useMemo(() => {
    return home?.wallet.balances.find((row) => row.currency === currency)?.available ?? 0;
  }, [home, currency]);

  const parsedDeposit = useMemo(() => {
    try {
      return { amount: parseOpeningDeposit(openingDeposit, currency), error: null as string | null };
    } catch (caught) {
      return { amount: 0, error: caught instanceof Error ? caught.message : "Enter a valid opening deposit." };
    }
  }, [openingDeposit, currency]);

  const insufficient =
    !parsedDeposit.error && parsedDeposit.amount > 0 && openingDepositExceedsAvailable(parsedDeposit.amount, available);

  async function reload() {
    const next = await getWalletHome();
    setHome(next);
    setAccounts(clientFacingTradingAccounts(next.accounts));
    setCurrencies(next.wallet.balances.map((row) => row.currency));
  }

  useEffect(() => {
    void reload();
  }, []);

  async function create(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current || processing || insufficient || parsedDeposit.error) return;
    setNote(null);
    inFlight.current = true;
    setProcessing(true);
    try {
      const next = await createTradingAccount({
        data: {
          kind: "real",
          leverage: Number(leverage),
          currency,
          openingDeposit: parsedDeposit.amount,
          idempotencyKey,
        },
      });
      setAccounts(clientFacingTradingAccounts(next));
      setOpeningDeposit("");
      setIdempotencyKey(crypto.randomUUID());
      await reload();
      setNote("Trading account created.");
    } catch (caught) {
      setNote(caught instanceof Error ? caught.message : "Could not create the account.");
    } finally {
      inFlight.current = false;
      setProcessing(false);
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
      <form onSubmit={(event) => void create(event)} className="grid gap-3 rounded-2xl border border-white/10 bg-[#161616] p-4 sm:grid-cols-2">
        <label className="grid gap-1 text-xs text-white/50">
          Currency
          <select
            value={currency}
            disabled={processing}
            onChange={(e) => setCurrency(e.target.value)}
            className="h-11 rounded-xl border border-white/15 bg-black px-3 text-sm text-white"
          >
            {currencies.map((item) => <option key={item}>{item}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-white/50">
          Leverage
          <select
            value={leverage}
            disabled={processing}
            onChange={(e) => setLeverage(e.target.value)}
            className="h-11 rounded-xl border border-white/15 bg-black px-3 text-sm text-white"
          >
            <option value="50">1:50</option>
            <option value="100">1:100</option>
            <option value="200">1:200</option>
            <option value="500">1:500</option>
          </select>
        </label>
        <label className="grid gap-1 text-xs text-white/50 sm:col-span-2">
          Opening deposit ({currency})
          <input
            value={openingDeposit}
            disabled={processing}
            onChange={(e) => setOpeningDeposit(e.target.value)}
            inputMode="decimal"
            placeholder="0"
            className="h-11 rounded-xl border border-white/15 bg-black px-3 text-sm text-white"
          />
        </label>
        <p className="text-sm text-white/70 sm:col-span-2">
          Available: <WalletAmount amount={available} kind="real" currency={currency} />
        </p>
        {parsedDeposit.error && openingDeposit.trim() !== "" && (
          <p className="text-sm text-white/70 sm:col-span-2">{parsedDeposit.error}</p>
        )}
        {insufficient && (
          <p className="text-sm text-white/70 sm:col-span-2">{insufficientOpeningDepositMessage(currency)}</p>
        )}
        <button
          type="submit"
          disabled={processing || insufficient || Boolean(parsedDeposit.error)}
          className="h-11 rounded-xl bg-white text-sm font-medium text-black disabled:opacity-40 sm:col-span-2"
        >
          {processing ? "Creating account…" : "Create account"}
        </button>
      </form>
      {note && <p className="text-sm text-white/70">{note}</p>}
    </div>
  );
}

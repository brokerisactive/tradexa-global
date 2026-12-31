import { useEffect, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { confirmFx, getWalletHome, lookupRecipient, moveFunds, previewFx } from "@/lib/finance.functions";
import { WalletAmount } from "@/components/wallet-amount";
import { liveTradingAccounts } from "@/lib/demo-isolation";

type Home = Awaited<ReturnType<typeof getWalletHome>>;

export function CustomerWallet() {
  const [home, setHome] = useState<Home | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [from, setFrom] = useState("USD");
  const [to, setTo] = useState("EUR");
  const [transferCurrency, setTransferCurrency] = useState("USD");
  const [amount, setAmount] = useState("100");
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof previewFx>> | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [transferKind, setTransferKind] = useState<"wallet_mt5" | "mt5_wallet" | "mt5_mt5" | "wallet_wallet">("wallet_mt5");
  const [accountId, setAccountId] = useState("");
  const [toAccountId, setToAccountId] = useState("");
  const [recipient, setRecipient] = useState("");
  const [recipientName, setRecipientName] = useState<string | null>(null);

  async function reload() {
    const next = await getWalletHome();
    setHome(next);
    const live = liveTradingAccounts(next.accounts);
    if (!accountId && live[0]) {
      setAccountId(live[0].id);
      setTransferCurrency(live[0].currency || next.wallet.localCurrency || "USD");
    }
  }

  useEffect(() => {
    void reload().catch((caught) => setError(caught instanceof Error ? caught.message : "Wallet unavailable."));
  }, []);

  async function onPreview(event: FormEvent) {
    event.preventDefault();
    setNote(null);
    try {
      setPreview(await previewFx({ data: { from, to, amount: Number(amount) } }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not preview the rate.");
    }
  }

  async function onConvert() {
    if (!preview) return;
    try {
      const result = await confirmFx({ data: { from: preview.from, to: preview.to, amount: preview.amount } });
      setNote(`Converted. Reference ${result.ref}.`);
      setPreview(null);
      await reload();
    } catch (caught) {
      setNote(caught instanceof Error ? caught.message : "Conversion failed.");
    }
  }

  async function onTransfer(event: FormEvent) {
    event.preventDefault();
    setNote(null);
    try {
      const result = await moveFunds({
        data: {
          kind: transferKind,
          amount: Number(amount),
          currency: transferCurrency,
          accountId,
          fromAccountId: accountId,
          toAccountId,
          recipient,
          idempotencyKey: crypto.randomUUID(),
        },
      });
      setNote(`Transfer completed. Reference ${result.ref}.`);
      await reload();
    } catch (caught) {
      setNote(caught instanceof Error ? caught.message : "Transfer failed.");
    }
  }

  if (error && !home) return <p className="text-sm text-down">{error}</p>;
  if (!home) return <p className="text-sm text-white/60">Loading wallet…</p>;

  const liveAccounts = liveTradingAccounts(home.accounts);

  return (
    <div className="grid gap-5">
      <section className="rounded-[1.6rem] bg-[#1c1c1c] px-5 py-6">
        <p className="text-xs tracking-[0.22em] text-white/55 uppercase">My Wallet</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">Multi-currency balances</h1>
        <p className="mt-2 text-sm text-white/60">Local currency {home.wallet.localCurrency}. Pending funds stay locked until a request finishes. Demo is system-funded and stays separate from this Real wallet.</p>
      </section>

      <section className="grid gap-3 sm:grid-cols-2">
        {home.wallet.balances.map((row) => (
          <article key={row.currency} className="rounded-2xl border border-white/10 bg-[#161616] p-4">
            <p className="text-xs tracking-[0.16em] text-white/50 uppercase">{row.currency}</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums">
              <WalletAmount amount={row.available} kind="real" currency={row.currency} />
            </p>
            <p className="mt-1 text-xs text-white/50">
              Locked <WalletAmount amount={row.locked} kind="real" currency={row.currency} />
            </p>
          </article>
        ))}
      </section>

      <div className="flex flex-wrap gap-2">
        <Link to="/dashboard/deposit" className="inline-flex h-11 items-center rounded-xl bg-white px-4 text-sm font-medium text-black">Deposit</Link>
        <Link to="/dashboard/withdraw" className="inline-flex h-11 items-center rounded-xl border border-white/15 px-4 text-sm">Withdraw</Link>
      </div>

      <section className="rounded-2xl border border-white/10 bg-[#161616] p-4 sm:p-5">
        <h2 className="text-2xl font-semibold">Manual currency conversion</h2>
        <form onSubmit={(event) => void onPreview(event)} className="mt-4 grid gap-2 sm:grid-cols-4">
          <select value={from} onChange={(e) => setFrom(e.target.value)} className="h-11 rounded-xl border border-white/15 bg-black px-3">
            {home.wallet.balances.map((row) => <option key={row.currency}>{row.currency}</option>)}
          </select>
          <select value={to} onChange={(e) => setTo(e.target.value)} className="h-11 rounded-xl border border-white/15 bg-black px-3">
            {home.wallet.balances.map((row) => <option key={row.currency}>{row.currency}</option>)}
          </select>
          <input value={amount} onChange={(e) => setAmount(e.target.value)} className="h-11 rounded-xl border border-white/15 bg-black px-3" />
          <button type="submit" className="h-11 rounded-xl bg-white text-sm font-medium text-black">Preview live rate</button>
        </form>
        {preview && (
          <div className="mt-4 rounded-xl border border-white/10 p-4 text-sm">
            <p>Rate {preview.rate.toFixed(6)} · {preview.source}</p>
            <p className="mt-1">
              You receive <WalletAmount amount={preview.destinationAmount} kind="real" currency={preview.to} />
            </p>
            <button type="button" onClick={() => void onConvert()} className="mt-3 h-11 rounded-xl bg-white px-4 text-sm font-medium text-black">
              Confirm conversion
            </button>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-white/10 bg-[#161616] p-4 sm:p-5">
        <h2 className="text-2xl font-semibold">Transfer</h2>
        <p className="mt-2 text-sm text-white/60">Transfers use Real wallet balances and Real or Standard MT5 accounts. Demo accounts cannot send or receive wallet funds.</p>
        <form onSubmit={(event) => void onTransfer(event)} className="mt-4 grid gap-2">
          <select value={transferKind} onChange={(e) => setTransferKind(e.target.value as typeof transferKind)} className="h-11 rounded-xl border border-white/15 bg-black px-3">
            <option value="wallet_mt5">Wallet → MT5 trading account</option>
            <option value="mt5_wallet">MT5 → Wallet</option>
            <option value="mt5_mt5">MT5 → MT5</option>
            <option value="wallet_wallet">Customer wallet → another customer wallet</option>
          </select>
          {(transferKind === "wallet_mt5" || transferKind === "mt5_wallet" || transferKind === "mt5_mt5") && (
            <select
              value={accountId}
              onChange={(e) => {
                const nextId = e.target.value;
                setAccountId(nextId);
                const selected = liveAccounts.find((account) => account.id === nextId);
                if (selected && (transferKind === "wallet_mt5" || transferKind === "mt5_wallet")) {
                  setTransferCurrency(selected.currency);
                }
              }}
              className="h-11 rounded-xl border border-white/15 bg-black px-3"
            >
              {liveAccounts.map((account) => (
                <option key={account.id} value={account.id}>{account.login} · {account.kind} · {account.currency}</option>
              ))}
            </select>
          )}
          {transferKind === "mt5_mt5" && (
            <select value={toAccountId} onChange={(e) => setToAccountId(e.target.value)} className="h-11 rounded-xl border border-white/15 bg-black px-3">
              <option value="">Destination MT5 account</option>
              {liveAccounts.map((account) => (
                <option key={account.id} value={account.id}>{account.login} · {account.kind}</option>
              ))}
            </select>
          )}
          {transferKind === "wallet_wallet" && (
            <div className="flex gap-2">
              <input value={recipient} onChange={(e) => setRecipient(e.target.value)} placeholder="Recipient email or username" className="h-11 flex-1 rounded-xl border border-white/15 bg-black px-3" />
              <button
                type="button"
                className="h-11 rounded-xl border border-white/15 px-3 text-sm"
                onClick={() => {
                  void lookupRecipient({ data: { query: recipient } }).then((row) => setRecipientName(row ? row.name : "No match"));
                }}
              >
                Look up
              </button>
            </div>
          )}
          {recipientName && <p className="text-sm text-white/60">{recipientName}</p>}
          <div className="grid gap-2 sm:grid-cols-2">
            <select value={transferCurrency} onChange={(e) => setTransferCurrency(e.target.value)} className="h-11 rounded-xl border border-white/15 bg-black px-3">
              {home.wallet.balances.map((row) => <option key={row.currency}>{row.currency}</option>)}
            </select>
            <input value={amount} onChange={(e) => setAmount(e.target.value)} className="h-11 rounded-xl border border-white/15 bg-black px-3" />
          </div>
          <button type="submit" className="h-11 rounded-xl bg-white text-sm font-medium text-black">Send transfer</button>
        </form>
      </section>
      {note && <p className="text-sm text-white/70">{note}</p>}
    </div>
  );
}

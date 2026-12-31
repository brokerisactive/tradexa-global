import { useEffect, useState, type FormEvent } from "react";
import { getWalletHome, startDeposit, uploadDepositProof } from "@/lib/finance.functions";
import { formatMoney } from "@/lib/currency";
import { liveTradingAccounts } from "@/lib/demo-isolation";

export function CustomerDeposit() {
  const [currency, setCurrency] = useState("USD");
  const [amount, setAmount] = useState("100");
  const [autoMt5Id, setAutoMt5Id] = useState("");
  const [accounts, setAccounts] = useState<Array<{ id: string; login: string; kind: string; currency: string }>>([]);
  const [currencies, setCurrencies] = useState<string[]>(["USD"]);
  const [request, setRequest] = useState<Awaited<ReturnType<typeof startDeposit>> | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    void getWalletHome().then((home) => {
      setAccounts(liveTradingAccounts(home.accounts));
      setCurrencies(home.wallet.balances.map((row) => row.currency));
    });
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setNote(null);
    try {
      setRequest(await startDeposit({ data: { currency, amount: Number(amount), autoMt5Id: autoMt5Id || null } }));
    } catch (caught) {
      setNote(caught instanceof Error ? caught.message : "Could not create the deposit request.");
    }
  }

  async function onFile(file: File | undefined) {
    if (!file || !request) return;
    const fileData = await file.text().catch(() => "");
    const reader = new FileReader();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      reader.onload = () => resolve(String(reader.result ?? ""));
      reader.onerror = () => reject(new Error("Could not read that file."));
      reader.readAsDataURL(file);
    });
    await uploadDepositProof({ data: { depositId: request.id, fileName: file.name, fileData: dataUrl || fileData } });
    setNote("Proof uploaded. Your Admin will confirm the payment before the wallet is credited.");
  }

  return (
    <div className="grid gap-5">
      <section className="rounded-[1.6rem] bg-[#1c1c1c] px-5 py-6">
        <p className="text-xs tracking-[0.22em] text-white/55 uppercase">Deposit Funds</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">Deposit to your wallet</h1>
        <p className="mt-2 text-sm text-white/60">Deposits credit the Real wallet only. Demo cannot be funded from a deposit. Auto-transfer is available for Real and Standard MT5 accounts.</p>
      </section>
      <form onSubmit={(event) => void submit(event)} className="grid gap-2 rounded-2xl border border-white/10 bg-[#161616] p-4">
        <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="h-11 rounded-xl border border-white/15 bg-black px-3">
          {currencies.map((item) => <option key={item}>{item}</option>)}
        </select>
        <input value={amount} onChange={(e) => setAmount(e.target.value)} className="h-11 rounded-xl border border-white/15 bg-black px-3" />
        <select value={autoMt5Id} onChange={(e) => setAutoMt5Id(e.target.value)} className="h-11 rounded-xl border border-white/15 bg-black px-3">
          <option value="">Keep funds in the wallet after approval</option>
          {accounts.filter((account) => account.currency === currency).map((account) => (
            <option key={account.id} value={account.id}>Auto-transfer to {account.login} ({account.kind} · {account.currency})</option>
          ))}
        </select>
        <button type="submit" className="h-11 rounded-xl bg-white text-sm font-medium text-black">Create deposit request</button>
      </form>
      {request && (
        <section className="rounded-2xl border border-white/10 bg-[#161616] p-4 text-sm">
          <p>Deposit {request.ref} is pending.</p>
          <p className="mt-2 font-medium">{request.payment.label}</p>
          <p className="mt-1 whitespace-pre-wrap text-white/70">{request.payment.details}</p>
          <p className="mt-2">Amount {formatMoney(Number(amount), currency)}</p>
          <label className="mt-3 block text-xs text-white/50">
            Upload proof of payment
            <input type="file" accept="image/*,.pdf" className="mt-2 block" onChange={(e) => void onFile(e.target.files?.[0])} />
          </label>
        </section>
      )}
      {note && <p className="text-sm text-white/70">{note}</p>}
    </div>
  );
}

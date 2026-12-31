import { useEffect, useState, type FormEvent } from "react";
import {
  deleteManagedClientPaymentDetails,
  getManagedClientPaymentDetails,
  saveManagedClientPaymentDetails,
} from "@/lib/finance.functions";

type PaymentHome = Awaited<ReturnType<typeof getManagedClientPaymentDetails>>;

const emptyForm = {
  methodId: "",
  bankName: "",
  accountName: "",
  accountNumber: "",
  sortCode: "",
  iban: "",
  swift: "",
  instructions: "",
  visibleHours: "2",
};

export function AdminClientPaymentDetails({
  clientId,
  onFlash,
  onError,
}: {
  clientId: string;
  onFlash: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [home, setHome] = useState<PaymentHome | null>(null);
  const [currency, setCurrency] = useState("USD");
  const [form, setForm] = useState(emptyForm);
  const [busy, setBusy] = useState(false);

  async function reload(nextCurrency = currency) {
    const next = await getManagedClientPaymentDetails({ data: { clientId } });
    setHome(next);
    const selected = next.currencies.some((row) => row.currency === nextCurrency)
      ? nextCurrency
      : next.currencies[0]?.currency ?? "USD";
    setCurrency(selected);
    const current = next.currencies.find((row) => row.currency === selected)?.details;
    setForm(
      current
        ? {
            methodId: current.methodId ?? "",
            bankName: current.bankName,
            accountName: current.accountName,
            accountNumber: current.accountNumber,
            sortCode: current.sortCode,
            iban: current.iban,
            swift: current.swift,
            instructions: current.instructions,
            visibleHours: String(current.visibleHours ?? 2),
          }
        : emptyForm,
    );
  }

  useEffect(() => {
    void reload().catch((caught) => onError(caught instanceof Error ? caught.message : "Could not load payment details."));
  }, [clientId]);

  function chooseCurrency(next: string) {
    setCurrency(next);
    const current = home?.currencies.find((row) => row.currency === next)?.details;
    setForm(
      current
        ? {
            methodId: current.methodId ?? "",
            bankName: current.bankName,
            accountName: current.accountName,
            accountNumber: current.accountNumber,
            sortCode: current.sortCode,
            iban: current.iban,
            swift: current.swift,
            instructions: current.instructions,
            visibleHours: String(current.visibleHours ?? 2),
          }
        : emptyForm,
    );
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const next = await saveManagedClientPaymentDetails({
        data: {
          clientId,
          currency,
          ...form,
          methodId: form.methodId || null,
          visibleHours: Number(form.visibleHours),
        },
      });
      setHome(next);
      onFlash(`Payment details saved for ${currency}.`);
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : "Could not save payment details.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      const next = await deleteManagedClientPaymentDetails({ data: { clientId, currency } });
      setHome(next);
      setForm(emptyForm);
      onFlash(`Payment details removed for ${currency}.`);
    } catch (caught) {
      onError(caught instanceof Error ? caught.message : "Could not remove payment details.");
    } finally {
      setBusy(false);
    }
  }

  const selected = home?.currencies.find((row) => row.currency === currency);

  return (
    <section className="mt-4 rounded-2xl border border-border bg-surface p-4">
      <h2 className="font-display text-xl">Payment details</h2>
      <p className="mt-1 text-sm text-muted">
        Save this Client’s own payment details for each wallet currency. A deposit request uses only the details for that currency.
      </p>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {(home?.currencies ?? []).map((row) => (
          <li key={row.currency}>
            <button
              type="button"
              onClick={() => chooseCurrency(row.currency)}
              className={`w-full rounded-xl border px-3 py-2 text-left text-sm ${
                currency === row.currency ? "border-primary" : "border-border"
              }`}
            >
              <p className="font-medium">{row.currency}</p>
              <p className="text-xs text-muted">
                {row.details ? row.details.setterLabel || "Details set" : "No details yet"}
              </p>
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={(event) => void save(event)} className="mt-4 grid gap-2 sm:grid-cols-2">
        {selected?.details?.setterLabel && (
          <p className="text-sm text-muted sm:col-span-2">{selected.details.setterLabel}</p>
        )}
        <label className="grid gap-1 text-xs text-muted">
          Currency
          <select
            value={currency}
            onChange={(event) => chooseCurrency(event.target.value)}
            className="h-11 rounded-xl border border-border bg-surface-2 px-3 text-sm text-fg"
          >
            {(home?.currencies ?? []).map((row) => (
              <option key={row.currency}>{row.currency}</option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-muted">
          Payment method
          <select
            value={form.methodId}
            onChange={(event) => setForm((current) => ({ ...current, methodId: event.target.value }))}
            className="h-11 rounded-xl border border-border bg-surface-2 px-3 text-sm text-fg"
          >
            <option value="">Any method</option>
            {(home?.methods ?? []).map((method) => (
              <option key={method.id} value={method.id}>
                {method.name}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-muted">
          Bank name
          <input
            value={form.bankName}
            onChange={(event) => setForm((current) => ({ ...current, bankName: event.target.value }))}
            className="h-11 rounded-xl border border-border bg-surface-2 px-3 text-sm text-fg"
            required
          />
        </label>
        <label className="grid gap-1 text-xs text-muted">
          Account name
          <input
            value={form.accountName}
            onChange={(event) => setForm((current) => ({ ...current, accountName: event.target.value }))}
            className="h-11 rounded-xl border border-border bg-surface-2 px-3 text-sm text-fg"
            required
          />
        </label>
        <label className="grid gap-1 text-xs text-muted sm:col-span-2">
          Account number
          <input
            value={form.accountNumber}
            onChange={(event) => setForm((current) => ({ ...current, accountNumber: event.target.value }))}
            className="h-11 rounded-xl border border-border bg-surface-2 px-3 text-sm text-fg"
            required
          />
        </label>
        <label className="grid gap-1 text-xs text-muted">
          Sort code (optional)
          <input
            value={form.sortCode}
            onChange={(event) => setForm((current) => ({ ...current, sortCode: event.target.value }))}
            className="h-11 rounded-xl border border-border bg-surface-2 px-3 text-sm text-fg"
          />
        </label>
        <label className="grid gap-1 text-xs text-muted">
          SWIFT (optional)
          <input
            value={form.swift}
            onChange={(event) => setForm((current) => ({ ...current, swift: event.target.value }))}
            className="h-11 rounded-xl border border-border bg-surface-2 px-3 text-sm text-fg"
          />
        </label>
        <label className="grid gap-1 text-xs text-muted sm:col-span-2">
          IBAN (optional)
          <input
            value={form.iban}
            onChange={(event) => setForm((current) => ({ ...current, iban: event.target.value }))}
            className="h-11 rounded-xl border border-border bg-surface-2 px-3 text-sm text-fg"
          />
        </label>
        <label className="grid gap-1 text-xs text-muted">
          Visible for (hours)
          <input
            type="number"
            min={1}
            max={72}
            step={1}
            value={form.visibleHours}
            onChange={(event) => setForm((current) => ({ ...current, visibleHours: event.target.value }))}
            className="h-11 rounded-xl border border-border bg-surface-2 px-3 text-sm text-fg"
            required
          />
        </label>
        <label className="grid gap-1 text-xs text-muted sm:col-span-2">
          Instructions / notes (optional)
          <textarea
            value={form.instructions}
            onChange={(event) => setForm((current) => ({ ...current, instructions: event.target.value }))}
            className="min-h-20 rounded-xl border border-border bg-surface-2 px-3 py-2 text-sm text-fg"
          />
        </label>
        <button type="submit" disabled={busy} className="h-11 rounded-xl bg-primary text-sm font-medium text-primary-fg disabled:opacity-40">
          {selected?.details ? "Update payment details" : "Save payment details"}
        </button>
        {selected?.details?.canEdit && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void remove()}
            className="h-11 rounded-xl border border-border text-sm disabled:opacity-40"
          >
            Remove {currency} details
          </button>
        )}
      </form>
    </section>
  );
}

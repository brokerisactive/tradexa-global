import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Check, ChevronRight, Loader2 } from "lucide-react";
import { WalletAmount } from "@/components/wallet-amount";
import {
  getClientDepositRequest,
  getDepositHome,
  getInboxNotifications,
  getOwnCurrencyPaymentDetails,
  startDeposit,
  uploadDepositProof,
} from "@/lib/finance.functions";
import { paymentDetailsAvailableMessage, paymentDetailsUpdatedMessage } from "@/lib/deposit-flow";
import { formatMoney } from "@/lib/currency";
import {
  DEPOSIT_ALREADY_CREATED_NOTE,
  DEPOSIT_WAITING_MESSAGE,
  clientDepositRowInteractive,
  clientDepositStatusLabel,
  depositCreateButtonPhase,
  depositReadyMessage,
  formatCountdown,
  remainingMs,
} from "@/lib/deposit-flow";

type Home = Awaited<ReturnType<typeof getDepositHome>>;
type Deposit = Home["deposits"][number];

function useCountdown(expiresAt: string | null, serverNow: string | null) {
  const offset = useMemo(() => {
    if (!serverNow) return 0;
    return Date.parse(serverNow) - Date.now();
  }, [serverNow]);
  const [now, setNow] = useState(() => Date.now() + offset);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now() + offset), 1000);
    return () => window.clearInterval(timer);
  }, [offset]);

  if (!expiresAt) return null;
  return formatCountdown(remainingMs(expiresAt, new Date(now)));
}

function DepositPanel({
  deposit,
  onRefresh,
  onNewRequest,
}: {
  deposit: Deposit;
  onRefresh: (next: Deposit) => void;
  onNewRequest: () => void;
}) {
  const countdown = useCountdown(deposit.expiresAt, deposit.serverNow);
  const [note, setNote] = useState<string | null>(null);
  const [detailsNotice, setDetailsNotice] = useState<"available" | "updated" | null>(null);

  useEffect(() => {
    setDetailsNotice(null);
  }, [deposit.id]);

  useEffect(() => {
    if (deposit.status !== "awaiting_payment_details" && deposit.status !== "awaiting_payment") return;
    const timer = window.setInterval(() => {
      void getClientDepositRequest({ data: { depositId: deposit.id } })
        .then((next) => {
          if (deposit.status === "awaiting_payment_details" && next.status === "awaiting_payment") {
            setDetailsNotice("available");
          } else if (
            next.status === "awaiting_payment" &&
            next.paymentDetails &&
            next.paymentDetails !== deposit.paymentDetails
          ) {
            setDetailsNotice("updated");
          }
          onRefresh(next);
        })
        .catch(() => undefined);
    }, 15000);
    return () => window.clearInterval(timer);
  }, [deposit.id, deposit.status, deposit.paymentDetails, onRefresh]);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setNote(null);
    try {
      const reader = new FileReader();
      const dataUrl = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result ?? ""));
        reader.onerror = () => reject(new Error("Could not read that file."));
        reader.readAsDataURL(file);
      });
      const next = await uploadDepositProof({
        data: { depositId: deposit.id, fileName: file.name, fileData: dataUrl },
      });
      onRefresh(next as Deposit);
      setNote("Receipt uploaded. We'll confirm the payment before the Real wallet is credited.");
    } catch (caught) {
      setNote(caught instanceof Error ? caught.message : "Could not upload the receipt.");
      const latest = await getClientDepositRequest({ data: { depositId: deposit.id } }).catch(() => null);
      if (latest) onRefresh(latest);
    }
  }

  return (
    <section className="rounded-2xl border border-white/10 bg-[#161616] p-4 text-sm">
      <p className="text-xs tracking-[0.18em] text-white/50 uppercase">Deposit request</p>
      <p className="mt-2 font-medium">
        {deposit.ref} · {formatMoney(deposit.amount, deposit.currency)} · {clientDepositStatusLabel(deposit.status)}
      </p>
      {deposit.paymentMethodName && <p className="mt-1 text-white/60">Payment method: {deposit.paymentMethodName}</p>}

      {deposit.status === "awaiting_payment_details" && (
        <p className="mt-3 text-white/80">{DEPOSIT_WAITING_MESSAGE}</p>
      )}

      {deposit.status === "awaiting_payment" && (
        <>
          {detailsNotice === "available" && (
            <p className="mt-3 text-white/80">{paymentDetailsAvailableMessage(deposit.currency)}</p>
          )}
          {detailsNotice === "updated" && (
            <p className="mt-3 text-white/80">{paymentDetailsUpdatedMessage(deposit.currency)}</p>
          )}
          <p className="mt-3 text-white/80">{depositReadyMessage(deposit.paymentWindowHours ?? 2)}</p>
          {countdown && (
            <p className="mt-3 font-display text-3xl tabular-nums" aria-live="polite">
              {countdown}
            </p>
          )}
          {deposit.paymentLabel && <p className="mt-3 font-medium">{deposit.paymentLabel}</p>}
          {deposit.paymentDetails && <p className="mt-1 whitespace-pre-wrap text-white/70">{deposit.paymentDetails}</p>}
          <label className="mt-3 block text-xs text-white/50">
            Upload deposit receipt
            <input
              type="file"
              accept="image/*,.pdf,application/pdf"
              className="mt-2 block"
              onChange={(event) => void onFile(event.target.files?.[0])}
            />
          </label>
        </>
      )}

      {deposit.status === "receipt_uploaded" && (
        <p className="mt-3 text-white/80">Pending verification and confirmation. The Real wallet is credited only after confirmation.</p>
      )}
      {deposit.status === "confirmed" && (
        <p className="mt-3 text-white/80">This deposit was confirmed and credited to your Real wallet.</p>
      )}
      {deposit.status === "rejected" && (
        <p className="mt-3 text-white/80">This deposit was rejected{deposit.decisionNote ? `: ${deposit.decisionNote}` : "."}</p>
      )}
      {deposit.status === "expired" && (
        <div className="mt-3 grid gap-3">
          <p className="text-white/80">This deposit request has expired.</p>
          <button type="button" className="h-11 rounded-xl bg-white text-sm font-medium text-black" onClick={onNewRequest}>
            Create a new deposit request
          </button>
        </div>
      )}
      {note && <p className="mt-3 text-white/70">{note}</p>}
    </section>
  );
}

export function CustomerDeposit() {
  const navigate = useNavigate();
  const [home, setHome] = useState<Home | null>(null);
  const [currency, setCurrency] = useState("USD");
  const [amount, setAmount] = useState("100");
  const [methodId, setMethodId] = useState("");
  const [active, setActive] = useState<Deposit | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(true);
  const [inbox, setInbox] = useState<Awaited<ReturnType<typeof getInboxNotifications>> | null>(null);
  const [currencyDetails, setCurrencyDetails] = useState<Awaited<ReturnType<typeof getOwnCurrencyPaymentDetails>> | null>(null);
  const [processing, setProcessing] = useState(false);
  const [succeeded, setSucceeded] = useState(false);
  const [createdCurrency, setCreatedCurrency] = useState<string | null>(null);
  const [createdAmount, setCreatedAmount] = useState<number | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const inFlight = useRef(false);
  const buttonPhase = depositCreateButtonPhase({
    processing,
    succeeded,
    createdCurrency,
    createdAmount,
    currency,
    amount,
  });

  async function reload(selectId?: string, keepForm = false) {
    const next = await getDepositHome();
    setHome(next);
    setInbox(await getInboxNotifications().catch(() => null));
    if (!methodId && next.methods[0]) setMethodId(next.methods[0].id);
    if (!next.currencies.includes(currency) && next.currencies[0]) setCurrency(next.currencies[0]);
    const chosen = selectId
      ? next.deposits.find((row) => row.id === selectId || row.ref === selectId) ?? next.deposits[0] ?? null
      : active
        ? next.deposits.find((row) => row.id === active.id) ?? next.deposits[0] ?? null
        : next.deposits.find((row) => row.status === "awaiting_payment" || row.status === "awaiting_payment_details") ?? null;
    setActive(chosen);
    if (
      !keepForm &&
      chosen &&
      (chosen.status === "awaiting_payment" || chosen.status === "awaiting_payment_details")
    ) {
      setShowForm(false);
    }
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get("ref");
    if (ref) {
      void navigate({ to: "/dashboard/deposit/$reference", params: { reference: ref } });
      return;
    }
    void reload().catch((caught) => {
      setNote(caught instanceof Error ? caught.message : "Deposit desk unavailable.");
    });
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void reload(active?.id, true).catch(() => undefined);
    }, 15000);
    return () => window.clearInterval(timer);
  }, [active?.id]);

  useEffect(() => {
    void getOwnCurrencyPaymentDetails({ data: { currency } })
      .then(setCurrencyDetails)
      .catch(() => setCurrencyDetails(null));
  }, [currency]);

  function resetCreateState() {
    setProcessing(false);
    setSucceeded(false);
    setCreatedCurrency(null);
    setCreatedAmount(null);
    setIdempotencyKey(crypto.randomUUID());
    inFlight.current = false;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current || processing) return;
    if (buttonPhase === "success") {
      setNote(DEPOSIT_ALREADY_CREATED_NOTE);
      return;
    }
    setNote(null);
    inFlight.current = true;
    setProcessing(true);
    try {
      const created = await startDeposit({
        data: { currency, amount: Number(amount), paymentMethodId: methodId, idempotencyKey },
      });
      setActive(created);
      setShowForm(true);
      setSucceeded(true);
      setCreatedCurrency(created.currency);
      setCreatedAmount(created.amount);
      await reload(created.id, true);
    } catch (caught) {
      setSucceeded(false);
      setCreatedCurrency(null);
      setCreatedAmount(null);
      setNote(caught instanceof Error ? caught.message : "Could not create the deposit request.");
    } finally {
      inFlight.current = false;
      setProcessing(false);
    }
  }

  if (!home) return <p className="text-sm text-white/60">{note ?? "Loading deposit desk…"}</p>;

  return (
    <div className="grid gap-5">
      <section className="rounded-[1.6rem] bg-[#1c1c1c] px-5 py-6">
        <p className="text-xs tracking-[0.22em] text-white/55 uppercase">Deposit Funds</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">Deposit to your Real wallet</h1>
        <p className="mt-2 text-sm text-white/60">
          Deposits credit the Real wallet only.
        </p>
      </section>

      {showForm && (
        <form onSubmit={(event) => void submit(event)} className="grid gap-3 rounded-2xl border border-white/10 bg-[#161616] p-4">
          <label className="grid gap-1 text-xs text-white/50">
            Currency
            <select
              value={currency}
              disabled={processing}
              onChange={(event) => {
                setCurrency(event.target.value);
                setIdempotencyKey(crypto.randomUUID());
                setNote(null);
              }}
              className="h-11 rounded-xl border border-white/15 bg-black px-3 text-sm text-white disabled:opacity-60"
            >
              {home.currencies.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-xs text-white/50">
            Amount ({currency})
            <input
              value={amount}
              disabled={processing}
              onChange={(event) => {
                setAmount(event.target.value);
                setIdempotencyKey(crypto.randomUUID());
                setNote(null);
              }}
              inputMode="decimal"
              className="h-11 rounded-xl border border-white/15 bg-black px-3 text-sm text-white disabled:opacity-60"
            />
          </label>
          <label className="grid gap-1 text-xs text-white/50">
            Payment method
            <select
              value={methodId}
              disabled={processing}
              onChange={(event) => setMethodId(event.target.value)}
              className="h-11 rounded-xl border border-white/15 bg-black px-3 text-sm text-white disabled:opacity-60"
            >
              {home.methods.map((method) => (
                <option key={method.id} value={method.id}>
                  {method.name}
                </option>
              ))}
            </select>
          </label>
          {currencyDetails ? (
            <div className="rounded-xl border border-white/10 p-3 text-sm">
              <p className="font-medium">{currencyDetails.label}</p>
              <p className="mt-1 whitespace-pre-wrap text-white/70">{currencyDetails.details}</p>
            </div>
          ) : (
            <p className="text-sm text-white/60">
              No payment details are saved for {currency} yet. We'll add the payment details shortly.
            </p>
          )}
          <button
            type="submit"
            disabled={processing || buttonPhase === "success"}
            aria-busy={processing}
            className={
              buttonPhase === "processing"
                ? "inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-amber-400 text-sm font-medium text-black disabled:opacity-100"
                : buttonPhase === "success"
                  ? "inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-emerald-500 text-sm font-medium text-black disabled:opacity-100"
                  : "h-11 rounded-xl bg-white text-sm font-medium text-black"
            }
          >
            {buttonPhase === "processing" && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            {buttonPhase === "success" && <Check className="size-4" aria-hidden="true" />}
            {buttonPhase === "processing"
              ? "Processing deposit request"
              : buttonPhase === "success"
                ? "Deposit request created successfully"
                : "Create deposit request"}
          </button>
          {buttonPhase === "success" && <p className="text-sm text-white/70">{DEPOSIT_ALREADY_CREATED_NOTE}</p>}
        </form>
      )}

      {active && (
        <DepositPanel
          deposit={active}
          onRefresh={(next) => {
            setActive(next);
            void reload(next.id);
          }}
          onNewRequest={() => {
            setActive(null);
            setShowForm(true);
            resetCreateState();
          }}
        />
      )}

      {active && !showForm && (
        <button
          type="button"
          className="h-11 rounded-xl border border-white/15 px-4 text-sm"
          onClick={() => {
            setActive(null);
            setShowForm(true);
            resetCreateState();
          }}
        >
          Create another deposit request
        </button>
      )}

      <section className="rounded-2xl border border-white/10 bg-[#161616] p-4">
        <h2 className="text-lg font-semibold">Your deposit requests</h2>
        <ul className="mt-3 grid gap-2">
          {home.deposits.length === 0 && <li className="text-sm text-white/60">No deposit requests yet.</li>}
          {home.deposits.map((row) => (
            <li key={row.id}>
              {clientDepositRowInteractive(row.status) ? (
                <Link
                  to="/dashboard/deposit/$reference"
                  params={{ reference: row.ref }}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-white/10 px-3 py-3 text-left text-sm transition hover:border-white/25 hover:bg-white/5 active:bg-white/10"
                >
                  <span className="min-w-0">
                    <span className="block truncate">
                      {row.ref} · <WalletAmount amount={row.amount} currency={row.currency} kind="real" />
                    </span>
                    <span className="mt-1 block text-white/60">{clientDepositStatusLabel(row.status)}</span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-white/50" aria-hidden="true" />
                </Link>
              ) : (
                <div
                  aria-disabled="true"
                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-white/5 px-3 py-3 text-left text-sm text-white/40"
                >
                  <span className="min-w-0">
                    <span className="block truncate">
                      {row.ref} · <WalletAmount amount={row.amount} currency={row.currency} kind="real" />
                    </span>
                    <span className="mt-1 block">{clientDepositStatusLabel(row.status)}</span>
                  </span>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
      {inbox && inbox.notifications.length > 0 && (
        <section className="rounded-2xl border border-white/10 bg-[#161616] p-4">
          <h2 className="text-lg font-semibold">Notifications</h2>
          <ul className="mt-3 grid gap-2">
            {inbox.notifications.slice(0, 6).map((item) => (
              <li key={item.id} className="text-sm text-white/70">
                <span className="font-medium text-white">{item.title}</span> · {item.body}
              </li>
            ))}
          </ul>
        </section>
      )}
      {note && <p className="text-sm text-white/70">{note}</p>}
    </div>
  );
}

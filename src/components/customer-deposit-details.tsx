import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { getClientDepositRequest, uploadDepositProof } from "@/lib/finance.functions";
import { WalletAmount } from "@/components/wallet-amount";
import {
  canUploadOrReplaceDepositReceipt,
  clientDepositStatusLabel,
  DEPOSIT_WAITING_MESSAGE,
  depositReadyMessage,
  formatCountdown,
  paymentDetailsAvailableMessage,
  paymentDetailsUpdatedMessage,
  remainingMs,
} from "@/lib/deposit-flow";

type Deposit = Awaited<ReturnType<typeof getClientDepositRequest>>;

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

function formatCreatedAt(value: string) {
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return value;
  return new Date(parsed).toLocaleString();
}

function statusBadgeClass(status: string) {
  if (status === "confirmed") return "bg-emerald-500/20 text-emerald-300";
  if (status === "rejected" || status === "expired") return "bg-white/10 text-white/70";
  if (status === "receipt_uploaded") return "bg-sky-500/20 text-sky-200";
  if (status === "awaiting_payment") return "bg-amber-400/20 text-amber-200";
  return "bg-white/10 text-white";
}

async function fileToDataUrl(file: File) {
  const reader = new FileReader();
  return new Promise<string>((resolve, reject) => {
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Could not read that file."));
    reader.readAsDataURL(file);
  });
}

export function CustomerDepositDetails({ reference }: { reference: string }) {
  const [deposit, setDeposit] = useState<Deposit | null>(null);
  const [missing, setMissing] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [detailsNotice, setDetailsNotice] = useState<"available" | "updated" | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewName, setPreviewName] = useState<string | null>(null);
  const [previewKind, setPreviewKind] = useState<"image" | "pdf" | null>(null);
  const countdown = useCountdown(deposit?.expiresAt ?? null, deposit?.serverNow ?? null);

  async function load() {
    try {
      const next = await getClientDepositRequest({ data: { depositId: reference } });
      setDeposit((current) => {
        if (current?.status === "awaiting_payment_details" && next.status === "awaiting_payment") {
          setDetailsNotice("available");
        } else if (
          current?.status === "awaiting_payment" &&
          next.status === "awaiting_payment" &&
          next.paymentDetails &&
          next.paymentDetails !== current.paymentDetails
        ) {
          setDetailsNotice("updated");
        }
        return next;
      });
      setMissing(false);
    } catch {
      setDeposit(null);
      setMissing(true);
    }
  }

  useEffect(() => {
    setDetailsNotice(null);
    void load();
  }, [reference]);

  useEffect(() => {
    if (!deposit) return;
    if (deposit.status !== "awaiting_payment_details" && deposit.status !== "awaiting_payment") return;
    const timer = window.setInterval(() => {
      void load();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [deposit?.id, deposit?.status, reference]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  async function onFile(file: File | undefined) {
    if (!file || !deposit) return;
    setNote(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
    setPreviewName(file.name);
    setPreviewKind(file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf") ? "pdf" : "image");
    try {
      const dataUrl = await fileToDataUrl(file);
      const next = await uploadDepositProof({
        data: { depositId: deposit.id, fileName: file.name, fileData: dataUrl },
      });
      setDeposit(next);
      setNote(
        deposit.status === "receipt_uploaded"
          ? "Receipt replaced. We'll confirm the payment before the Real wallet is credited."
          : "Receipt uploaded. We'll confirm the payment before the Real wallet is credited.",
      );
    } catch (caught) {
      setNote(caught instanceof Error ? caught.message : "Could not upload the receipt.");
      await load();
    }
  }

  if (missing) {
    return (
      <section className="rounded-2xl border border-white/10 bg-[#161616] p-4">
        <h1 className="text-2xl font-semibold">Deposit request not found</h1>
        <p className="mt-2 text-sm text-white/60">That deposit request is not available on this account.</p>
        <Link to="/dashboard/deposit" className="mt-4 inline-flex h-11 items-center rounded-xl bg-white px-4 text-sm font-medium text-black">
          Back to Deposit Funds
        </Link>
      </section>
    );
  }

  if (!deposit) return <p className="text-sm text-white/60">Loading deposit request…</p>;

  const statusLabel = clientDepositStatusLabel(deposit.status);
  const canUpload = canUploadOrReplaceDepositReceipt({
    status: deposit.status,
    expiresAt: deposit.expiresAt,
    now: new Date(deposit.serverNow),
  });
  const receiptIsPdf = (deposit.proofName ?? "").toLowerCase().endsWith(".pdf");

  return (
    <div className="grid gap-5">
      <section className="rounded-[1.6rem] bg-[#1c1c1c] px-5 py-6">
        <p className="text-xs tracking-[0.22em] text-white/55 uppercase">Deposit request details</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">{deposit.ref}</h1>
        <p className="mt-2 text-sm text-white/60">Created {formatCreatedAt(deposit.createdAt)}</p>
      </section>

      <section className="grid gap-4 rounded-2xl border border-white/10 bg-[#161616] p-4 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <WalletAmount amount={deposit.amount} currency={deposit.currency} kind="real" className="text-2xl font-semibold" />
          <span className={`rounded-full px-3 py-1 text-xs font-medium ${statusBadgeClass(deposit.status)}`}>{statusLabel}</span>
        </div>
        <dl className="grid gap-2 text-white/80">
          <div className="flex justify-between gap-3">
            <dt className="text-white/50">Currency</dt>
            <dd>{deposit.currency}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-white/50">Payment method</dt>
            <dd>{deposit.paymentMethodName ?? "—"}</dd>
          </div>
        </dl>

        {deposit.status === "awaiting_payment_details" && <p className="text-white/80">{DEPOSIT_WAITING_MESSAGE}</p>}

        {deposit.status === "awaiting_payment" && (
          <>
            {detailsNotice === "available" && <p className="text-white/80">{paymentDetailsAvailableMessage(deposit.currency)}</p>}
            {detailsNotice === "updated" && <p className="text-white/80">{paymentDetailsUpdatedMessage(deposit.currency)}</p>}
            <p className="text-white/80">{depositReadyMessage(deposit.paymentWindowHours ?? 2)}</p>
            {countdown && (
              <p className="font-display text-3xl tabular-nums" aria-live="polite">
                {countdown}
              </p>
            )}
          </>
        )}

        {(deposit.status === "awaiting_payment" ||
          deposit.status === "receipt_uploaded" ||
          deposit.status === "confirmed" ||
          deposit.status === "rejected") &&
          (deposit.paymentLabel || deposit.paymentDetails) && (
            <>
              {deposit.paymentLabel && <p className="font-medium">{deposit.paymentLabel}</p>}
              {deposit.paymentDetails && <p className="whitespace-pre-wrap text-white/70">{deposit.paymentDetails}</p>}
            </>
          )}

        {canUpload && (
          <label className="block text-xs text-white/50">
            {deposit.status === "receipt_uploaded" ? "Replace deposit receipt" : "Upload deposit receipt"}
            <input
              type="file"
              accept="image/*,.pdf,application/pdf"
              className="mt-2 block"
              onChange={(event) => void onFile(event.target.files?.[0])}
            />
          </label>
        )}

        {previewUrl && (
          <div className="rounded-xl border border-white/10 p-3">
            <p className="text-xs text-white/50">Selected file{previewName ? `: ${previewName}` : ""}</p>
            {previewKind === "image" ? (
              <img src={previewUrl} alt="Receipt preview" className="mt-2 max-h-64 rounded-lg object-contain" />
            ) : (
              <iframe title="Receipt preview" src={previewUrl} className="mt-2 h-64 w-full rounded-lg bg-white" />
            )}
          </div>
        )}

        {(deposit.status === "receipt_uploaded" || deposit.status === "confirmed" || deposit.status === "rejected") &&
          deposit.proofUrl && (
            <div className="rounded-xl border border-white/10 p-3">
              <p className="font-medium">Uploaded receipt{deposit.proofName ? ` · ${deposit.proofName}` : ""}</p>
              {deposit.receiptUploadedAt && (
                <p className="mt-1 text-white/60">Uploaded {formatCreatedAt(deposit.receiptUploadedAt)}</p>
              )}
              {receiptIsPdf ? (
                <iframe title="Uploaded receipt" src={deposit.proofUrl} className="mt-2 h-64 w-full rounded-lg bg-white" />
              ) : (
                <img src={deposit.proofUrl} alt="Uploaded deposit receipt" className="mt-2 max-h-64 rounded-lg object-contain" />
              )}
              <a href={deposit.proofUrl} className="mt-2 inline-block text-white/70 underline" target="_blank" rel="noreferrer">
                Open receipt
              </a>
            </div>
          )}

        {deposit.status === "receipt_uploaded" && (
          <p className="text-white/80">Pending verification and confirmation. The Real wallet is credited only after confirmation.</p>
        )}
        {deposit.status === "confirmed" && (
          <p className="text-white/80">
            Confirmed. This deposit was credited to your Real wallet.{" "}
            <Link to="/dashboard/wallet" className="underline">
              Open My Wallet
            </Link>
          </p>
        )}
        {deposit.status === "rejected" && (
          <p className="text-white/80">This deposit was rejected{deposit.decisionNote ? `: ${deposit.decisionNote}` : "."}</p>
        )}
        {deposit.status === "expired" && <p className="text-white/80">This deposit request has expired.</p>}

        {(deposit.status === "expired" || deposit.status === "rejected") && (
          <Link to="/dashboard/deposit" className="inline-flex h-11 items-center justify-center rounded-xl bg-white text-sm font-medium text-black">
            Create new deposit request
          </Link>
        )}

        {note && <p className="text-white/70">{note}</p>}
      </section>

      <Link to="/dashboard/deposit" className="text-sm text-white/70 underline">
        Back to Deposit Funds
      </Link>
    </div>
  );
}

import { useEffect, useState, type FormEvent } from "react";
import {
  attachDepositDetails,
  getAdminFinance,
  getSupportThread,
  markInboxRead,
  postWalletAdjustment,
  reviewDeposit,
  reviewVerification,
  reviewWithdrawal,
  saveAdminPaymentAccount,
  saveManagedPaymentMethod,
  sendSupportReply,
  updateClientAccountStatus,
} from "@/lib/finance.functions";
import { depositStatusLabel } from "@/lib/deposit-flow";
import { openDepositReceipt } from "@/lib/deposit-receipt";

export function AdminFinancePage() {
  const [data, setData] = useState<Awaited<ReturnType<typeof getAdminFinance>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [currency, setCurrency] = useState("USD");
  const [label, setLabel] = useState("");
  const [details, setDetails] = useState("");
  const [asDefault, setAsDefault] = useState(false);
  const [clientId, setClientId] = useState("");
  const [adjustAmount, setAdjustAmount] = useState("0");
  const [adjustNote, setAdjustNote] = useState("");
  const [ticketId, setTicketId] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [thread, setThread] = useState<Array<{ id: string; author_name: string; body: string }>>([]);
  const [methodName, setMethodName] = useState("");
  const [attachLabel, setAttachLabel] = useState<Record<string, string>>({});
  const [attachDetails, setAttachDetails] = useState<Record<string, string>>({});
  const [rejectReason, setRejectReason] = useState<Record<string, string>>({});
  const highlight = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("deposit") : null;

  async function reload() {
    setData(await getAdminFinance());
  }

  useEffect(() => {
    void reload().catch((caught) => setError(caught instanceof Error ? caught.message : "Finance desk unavailable."));
  }, []);

  async function savePayment(event: FormEvent) {
    event.preventDefault();
    try {
      await saveAdminPaymentAccount({ data: { currency, label, details, asDefault } });
      setNote("Payment account saved.");
    } catch (caught) {
      setNote(caught instanceof Error ? caught.message : "Could not save payment details.");
    }
  }

  if (error) return <main className="px-4 py-5 text-sm text-down">{error}</main>;
  if (!data) return <main className="px-4 py-5 text-sm text-muted">Loading finance desk…</main>;

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-5 sm:px-6">
      <h1 className="font-display text-3xl">Finance and verification</h1>
      <p className="text-sm text-muted">Review Client deposits, withdrawals, identity checks, and support. Open Manage Clients for a single Client’s full wallet.</p>
      {note && <p className="text-sm text-muted">{note}</p>}

      <section className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-2xl">Notifications</h2>
          {data.unreadNotifications > 0 && (
            <button type="button" className="text-sm underline" onClick={() => void markInboxRead().then(reload)}>
              Mark all read
            </button>
          )}
        </div>
        {data.notifications.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No deposit notifications yet.</p>
        ) : (
          <ul className="mt-3 grid gap-2">
            {data.notifications.map((item) => (
              <li key={item.id} className={`rounded-xl border border-border p-3 text-sm ${item.readAt ? "text-muted" : ""}`}>
                <p className="font-medium">{item.title}</p>
                <p className="text-xs text-muted">{item.body}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-border bg-surface p-4">
        <h2 className="font-display text-2xl">Payment methods</h2>
        <p className="mt-1 text-sm text-muted">Clients choose from this list when they create a Real wallet deposit request.</p>
        <ul className="mt-3 grid gap-2">
          {data.methods.map((method) => (
            <li key={method.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border px-3 py-2 text-sm">
              <span>
                {method.name}
                {!method.active ? " · inactive" : ""}
              </span>
              <button
                type="button"
                className="h-10 rounded-xl border border-border px-3"
                onClick={() =>
                  void saveManagedPaymentMethod({ data: { id: method.id, name: method.name, active: !method.active } }).then(reload)
                }
              >
                {method.active ? "Disable" : "Enable"}
              </button>
            </li>
          ))}
        </ul>
        <form
          className="mt-3 flex flex-wrap gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void saveManagedPaymentMethod({ data: { name: methodName } })
              .then(() => {
                setMethodName("");
                return reload();
              })
              .catch((caught) => setNote(caught instanceof Error ? caught.message : "Could not save the payment method."));
          }}
        >
          <input
            value={methodName}
            onChange={(event) => setMethodName(event.target.value)}
            placeholder="New payment method"
            className="h-11 flex-1 rounded-xl border border-border bg-surface-2 px-3"
          />
          <button type="submit" className="h-11 rounded-xl bg-primary px-4 text-sm font-medium text-primary-fg">
            Add method
          </button>
        </form>
      </section>

      <section className="rounded-2xl border border-border bg-surface p-4">
        <h2 className="font-display text-2xl">Payment account details</h2>
        <form onSubmit={(event) => void savePayment(event)} className="mt-3 grid gap-2">
          <input value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} className="h-11 rounded-xl border border-border bg-surface-2 px-3" />
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Label" className="h-11 rounded-xl border border-border bg-surface-2 px-3" />
          <textarea value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Bank, wallet, or payment instructions" className="min-h-20 rounded-xl border border-border bg-surface-2 px-3 py-2" />
          <label className="text-sm text-muted">
            <input type="checkbox" checked={asDefault} onChange={(e) => setAsDefault(e.target.checked)} className="mr-2" />
            TwinkleTechnician default
          </label>
          <button type="submit" className="h-11 rounded-xl bg-primary text-sm font-medium text-primary-fg">Save payment details</button>
        </form>
      </section>

      <section className="rounded-2xl border border-border bg-surface p-4">
        <h2 className="font-display text-2xl">Deposit requests</h2>
        <ul className="mt-3 grid gap-3">
          {data.deposits.map((row) => (
            <li
              key={String(row.id)}
              id={`deposit-${row.ref}`}
              className={`rounded-xl border p-3 text-sm ${highlight === row.ref ? "border-primary" : "border-border"}`}
            >
              <p>
                {row.clientName ? `${row.clientName} · ` : ""}
                {row.ref} · {row.currency} {row.amount} · {row.statusLabel || depositStatusLabel(row.status)}
              </p>
              {row.paymentMethodName ? <p className="text-xs text-muted">Method: {row.paymentMethodName}</p> : null}
              {row.paymentDetails ? (
                <p className="mt-1 whitespace-pre-wrap text-xs text-muted">{row.paymentDetails}</p>
              ) : null}
              {row.proof_name ? <p className="text-xs text-muted">Receipt: {row.proof_name}</p> : <p className="text-xs text-muted">No receipt uploaded yet.</p>}
              {row.proof_url ? (
                <button
                  type="button"
                  className="text-xs underline"
                  onClick={() => void openDepositReceipt(String(row.proof_url))}
                >
                  View receipt
                </button>
              ) : null}
              {row.status === "awaiting_payment_details" && (
                <form
                  className="mt-3 grid gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void attachDepositDetails({
                      data: {
                        depositId: row.id,
                        label: attachLabel[row.id] ?? "",
                        details: attachDetails[row.id] ?? "",
                      },
                    })
                      .then(reload)
                      .catch((caught) => setNote(caught instanceof Error ? caught.message : "Could not attach payment details."));
                  }}
                >
                  <p className="text-xs text-muted">Awaiting payment details</p>
                  <input
                    value={attachLabel[row.id] ?? ""}
                    onChange={(event) => setAttachLabel((current) => ({ ...current, [row.id]: event.target.value }))}
                    placeholder="Agent or payment account label"
                    className="h-11 rounded-xl border border-border bg-surface-2 px-3"
                  />
                  <textarea
                    value={attachDetails[row.id] ?? ""}
                    onChange={(event) => setAttachDetails((current) => ({ ...current, [row.id]: event.target.value }))}
                    placeholder="Account details the Client should pay to"
                    className="min-h-20 rounded-xl border border-border bg-surface-2 px-3 py-2"
                  />
                  <button type="submit" className="h-10 rounded-xl bg-primary px-3 text-primary-fg">
                    Attach payment details
                  </button>
                </form>
              )}
              {row.status === "receipt_uploaded" && (
                <div className="mt-2 grid gap-2">
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="h-10 rounded-xl bg-primary px-3 text-primary-fg" onClick={() => void reviewDeposit({ data: { ref: row.ref, approve: true, amount: row.amount } }).then(reload)}>
                      Confirm
                    </button>
                  </div>
                  <input
                    value={rejectReason[row.id] ?? ""}
                    onChange={(event) => setRejectReason((current) => ({ ...current, [row.id]: event.target.value }))}
                    placeholder="Rejection reason"
                    className="h-11 rounded-xl border border-border bg-surface-2 px-3"
                  />
                  <button
                    type="button"
                    className="h-10 rounded-xl border border-border px-3"
                    onClick={() =>
                      void reviewDeposit({ data: { ref: row.ref, approve: false, note: rejectReason[row.id] || "" } })
                        .then(reload)
                        .catch((caught) => setNote(caught instanceof Error ? caught.message : "Could not reject the deposit."))
                    }
                  >
                    Reject
                  </button>
                </div>
              )}
              {(row.status === "awaiting_payment" || row.status === "awaiting_payment_details") && (
                <div className="mt-2 grid gap-2">
                  <input
                    value={rejectReason[row.id] ?? ""}
                    onChange={(event) => setRejectReason((current) => ({ ...current, [row.id]: event.target.value }))}
                    placeholder="Rejection reason"
                    className="h-11 rounded-xl border border-border bg-surface-2 px-3"
                  />
                  <button
                    type="button"
                    className="h-10 w-fit rounded-xl border border-border px-3"
                    onClick={() =>
                      void reviewDeposit({ data: { ref: row.ref, approve: false, note: rejectReason[row.id] || "" } })
                        .then(reload)
                        .catch((caught) => setNote(caught instanceof Error ? caught.message : "Could not reject the deposit."))
                    }
                  >
                    Reject
                  </button>
                </div>
              )}
              {row.decisionNote ? <p className="mt-2 text-xs text-muted">{row.decisionNote}</p> : null}
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl border border-border bg-surface p-4">
        <h2 className="font-display text-2xl">Withdrawal requests</h2>
        <ul className="mt-3 grid gap-3">
          {data.withdrawals.map((row) => (
            <li key={String(row.id)} className="rounded-xl border border-border p-3 text-sm">
              <p>{row.ref} · {row.currency} {row.amount} · {row.status}</p>
              <p className="text-xs text-muted">{row.destination}</p>
              {row.status === "pending" && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="h-10 rounded-xl bg-primary px-3 text-primary-fg"
                    onClick={() => {
                      const payoutRef = window.prompt("Payout reference") ?? "";
                      void reviewWithdrawal({ data: { ref: row.ref, approve: true, payoutRef } }).then(reload);
                    }}
                  >
                    Approve and record payout
                  </button>
                  <button type="button" className="h-10 rounded-xl border border-border px-3" onClick={() => void reviewWithdrawal({ data: { ref: row.ref, approve: false, note: "Rejected" } }).then(reload)}>
                    Reject and unlock
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl border border-border bg-surface p-4">
        <h2 className="font-display text-2xl">Identity verifications</h2>
        <ul className="mt-3 grid gap-3">
          {data.verifications.map((row) => (
            <li key={String(row.id)} className="rounded-xl border border-border p-3 text-sm">
              <p>{row.name} · {row.doc_type} · {row.verification_status}</p>
              <p className="text-xs text-muted">{row.details}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" className="h-10 rounded-xl bg-primary px-3 text-primary-fg" onClick={() => void reviewVerification({ data: { clientId: row.client_id, decision: "approved", note: "Documents accepted" } }).then(reload)}>
                  Approve
                </button>
                <button type="button" className="h-10 rounded-xl border border-border px-3" onClick={() => void reviewVerification({ data: { clientId: row.client_id, decision: "rejected", note: "Documents rejected" } }).then(reload)}>
                  Reject
                </button>
                <select
                  className="h-10 rounded-xl border border-border bg-surface-2 px-2"
                  defaultValue="active"
                  onChange={(e) => void updateClientAccountStatus({ data: { clientId: row.client_id, status: e.target.value } })}
                >
                  <option value="active">Active</option>
                  <option value="restricted">Restricted</option>
                  <option value="suspended">Suspended</option>
                  <option value="closed">Closed</option>
                </select>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl border border-border bg-surface p-4">
        <h2 className="font-display text-2xl">Real wallet adjustment or refund</h2>
        <p className="mt-1 text-sm text-muted">These tools change Real wallet balances only. Demo is system-funded and cannot be adjusted here.</p>
        <form
          className="mt-3 grid gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void postWalletAdjustment({
              data: { clientId, currency, amount: Number(adjustAmount), category: Number(adjustAmount) > 0 ? "Refund" : "Adjustment", note: adjustNote },
            }).then(() => setNote("Ledger adjustment recorded.")).catch((caught) => setNote(caught instanceof Error ? caught.message : "Adjustment failed."));
          }}
        >
          <input value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="Client id" className="h-11 rounded-xl border border-border bg-surface-2 px-3" />
          <input value={adjustAmount} onChange={(e) => setAdjustAmount(e.target.value)} className="h-11 rounded-xl border border-border bg-surface-2 px-3" />
          <input value={adjustNote} onChange={(e) => setAdjustNote(e.target.value)} placeholder="Note" className="h-11 rounded-xl border border-border bg-surface-2 px-3" />
          <button type="submit" className="h-11 rounded-xl bg-primary text-sm font-medium text-primary-fg">Post ledger entry</button>
        </form>
      </section>

      <section className="rounded-2xl border border-border bg-surface p-4">
        <h2 className="font-display text-2xl">Support</h2>
        <ul className="mt-3 grid gap-2">
          {data.tickets.map((ticket) => (
            <li key={ticket.id}>
              <button
                type="button"
                className="text-sm underline"
                onClick={() => {
                  setTicketId(ticket.id);
                  void getSupportThread({ data: { ticketId: ticket.id } }).then(setThread);
                }}
              >
                {ticket.subject}
              </button>
            </li>
          ))}
        </ul>
        {ticketId && (
          <div className="mt-3">
            {thread.map((message) => (
              <p key={message.id} className="text-sm">{message.author_name}: {message.body}</p>
            ))}
            <form
              className="mt-2 flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void sendSupportReply({ data: { ticketId, body: reply } }).then(async () => {
                  setReply("");
                  setThread(await getSupportThread({ data: { ticketId } }));
                });
              }}
            >
              <input value={reply} onChange={(e) => setReply(e.target.value)} className="h-11 flex-1 rounded-xl border border-border bg-surface-2 px-3" />
              <button type="submit" className="h-11 rounded-xl bg-primary px-4 text-sm text-primary-fg">Reply</button>
            </form>
          </div>
        )}
      </section>
    </main>
  );
}

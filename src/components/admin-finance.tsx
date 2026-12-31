import { useEffect, useState, type FormEvent } from "react";
import {
  getAdminFinance,
  getSupportThread,
  postWalletAdjustment,
  reviewDeposit,
  reviewVerification,
  reviewWithdrawal,
  saveAdminPaymentAccount,
  sendSupportReply,
  updateClientAccountStatus,
} from "@/lib/finance.functions";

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
      <p className="text-sm text-muted">Review Customer deposits, withdrawals, identity checks, and support. Open Manage Customers for a single Customer’s full wallet.</p>
      {note && <p className="text-sm text-muted">{note}</p>}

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
            <li key={String(row.id)} className="rounded-xl border border-border p-3 text-sm">
              <p>{row.ref} · {row.currency} {row.amount} · {row.status}</p>
              {row.proof_name ? <p className="text-xs text-muted">Proof: {row.proof_name}</p> : <p className="text-xs text-muted">No proof uploaded yet.</p>}
              {row.proof_data ? <a className="text-xs underline" href={row.proof_data} target="_blank" rel="noreferrer">View proof</a> : null}
              {row.status === "pending" && (
                <div className="mt-2 flex gap-2">
                  <button type="button" className="h-10 rounded-xl bg-primary px-3 text-primary-fg" onClick={() => void reviewDeposit({ data: { ref: row.ref, approve: true, amount: row.amount } }).then(reload)}>
                    Approve
                  </button>
                  <button type="button" className="h-10 rounded-xl border border-border px-3" onClick={() => void reviewDeposit({ data: { ref: row.ref, approve: false, note: "Rejected" } }).then(reload)}>
                    Reject
                  </button>
                </div>
              )}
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
          <input value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="Customer id" className="h-11 rounded-xl border border-border bg-surface-2 px-3" />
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

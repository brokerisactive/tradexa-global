import { useEffect, useState, type FormEvent } from "react";
import { accountStatusLabel, verificationLabel } from "@/lib/account-permissions";
import { signOut } from "@/lib/auth/client";
import { UserButton } from "@/lib/auth/gates";
import { getProfileFinance, sendVerification } from "@/lib/finance.functions";
import { useCustomerDashboard } from "@/lib/use-customer-dashboard";

export function CustomerSettings() {
  const { data, error, loading } = useCustomerDashboard();
  const [finance, setFinance] = useState<Awaited<ReturnType<typeof getProfileFinance>> | null>(null);
  const [docType, setDocType] = useState("Passport");
  const [details, setDetails] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    void getProfileFinance().then(setFinance).catch(() => setFinance(null));
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      await sendVerification({ data: { docType, details } });
      setFinance(await getProfileFinance());
      setNote("Verification submitted.");
    } catch (caught) {
      setNote(caught instanceof Error ? caught.message : "Could not submit verification.");
    }
  }

  if (loading && !data) return <p className="text-sm text-white/60">Loading account settings…</p>;
  if (error && !data) return <p className="text-sm text-down">{error}</p>;
  if (!data) return null;

  const fullName = [data.profile.firstName, data.profile.surname].filter(Boolean).join(" ") || data.name;
  const registered = new Date(data.registeredAt).toLocaleDateString("en-GB");

  return (
    <div className="grid gap-5">
      <section className="rounded-[1.6rem] bg-[#1c1c1c] px-5 py-6">
        <p className="text-xs tracking-[0.22em] text-white/55 uppercase">My Profile</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">{fullName}</h1>
        <p className="mt-2 text-sm text-white/60">
          Verification {finance ? verificationLabel(finance.gate.verification) : "Pending verification"} · Account{" "}
          {finance ? accountStatusLabel(finance.gate.account) : "Active"}
        </p>
      </section>

      <section className="rounded-2xl border border-white/10 bg-[#161616] p-4 sm:p-5">
        <h2 className="text-2xl font-semibold">Personal information</h2>
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="text-xs text-white/45">Name</dt><dd>{fullName}</dd></div>
          <div><dt className="text-xs text-white/45">Email</dt><dd>{data.email}</dd></div>
          <div><dt className="text-xs text-white/45">Username</dt><dd>{data.profile.username || "—"}</dd></div>
          <div><dt className="text-xs text-white/45">Country</dt><dd>{data.profile.country || "—"}</dd></div>
          <div><dt className="text-xs text-white/45">Phone</dt><dd>{data.profile.phone || "—"}</dd></div>
          <div><dt className="text-xs text-white/45">Registration date</dt><dd>{registered}</dd></div>
          <div><dt className="text-xs text-white/45">Withdrawals</dt><dd>{finance?.gate.verification === "approved" && finance.gate.account === "active" ? "Unlocked" : "Locked until Approved"}</dd></div>
        </dl>
      </section>

      <section className="rounded-2xl border border-white/10 bg-[#161616] p-4 sm:p-5">
        <h2 className="text-2xl font-semibold">Identity verification</h2>
        <form onSubmit={(event) => void submit(event)} className="mt-4 grid gap-2">
          <select value={docType} onChange={(e) => setDocType(e.target.value)} className="h-11 rounded-xl border border-white/15 bg-black px-3">
            <option>Passport</option>
            <option>National ID</option>
            <option>Driver license</option>
          </select>
          <textarea value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Document number and details" className="min-h-20 rounded-xl border border-white/15 bg-black px-3 py-2" />
          <button type="submit" className="h-11 rounded-xl bg-white text-sm font-medium text-black">Submit verification</button>
        </form>
        <h3 className="mt-5 text-sm font-medium">Decision history</h3>
        <ul className="mt-2 grid gap-2 text-sm text-white/70">
          {(finance?.history ?? []).length === 0 && <li>No decisions yet.</li>}
          {(finance?.history ?? []).map((row, index) => (
            <li key={`${row.created_at}-${index}`}>
              {row.decision} by {row.actor_name} · {row.note || "No note"} · {new Date(String(row.created_at)).toLocaleString()}
            </li>
          ))}
        </ul>
        {note && <p className="mt-3 text-sm text-white/70">{note}</p>}
      </section>

      <section className="rounded-2xl border border-white/10 bg-[#161616] p-4 sm:p-5">
        <h2 className="text-2xl font-semibold">Security</h2>
        <div className="mt-4"><UserButton /></div>
        <button
          type="button"
          disabled={signingOut}
          onClick={() => {
            setSigningOut(true);
            void signOut().catch(() => setSigningOut(false));
          }}
          className="mt-4 h-11 rounded-xl border border-white/15 px-4 text-sm disabled:opacity-40"
        >
          {signingOut ? "Signing out…" : "Sign out"}
        </button>
      </section>
    </div>
  );
}

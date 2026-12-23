import { useState } from "react";
import { verificationLabel } from "@/lib/dashboard-math";
import { signOut } from "@/lib/auth/client";
import { UserButton } from "@/lib/auth/gates";
import { useCustomerDashboard } from "@/lib/use-customer-dashboard";

export function CustomerSettings() {
  const { data, error, loading } = useCustomerDashboard();
  const [signingOut, setSigningOut] = useState(false);

  if (loading && !data) return <p className="text-sm text-white/60">Loading account settings…</p>;
  if (error && !data) return <p className="text-sm text-down">{error}</p>;
  if (!data) return null;

  const badge = verificationLabel(data.emailVerified, data.accountStatus);
  const fullName = [data.profile.firstName, data.profile.surname].filter(Boolean).join(" ") || data.name;

  return (
    <div className="grid gap-5">
      <section className="rounded-[1.6rem] bg-[#1c1c1c] px-5 py-6">
        <p className="text-xs tracking-[0.22em] text-white/55 uppercase">My Profile</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">{fullName}</h1>
        <p className="mt-2 text-sm text-white/60">{badge}</p>
        <p className="mt-2 text-sm text-white/60">
          Email {data.emailVerified ? "verified" : "not verified"} · Trading account {data.accountStatus}
        </p>
      </section>

      <section className="rounded-2xl border border-white/10 bg-[#161616] p-4 sm:p-5">
        <h2 className="font-display text-2xl">Account record</h2>
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-white/45">Name</dt>
            <dd>{fullName}</dd>
          </div>
          <div>
            <dt className="text-xs text-white/45">Email</dt>
            <dd>{data.email}</dd>
          </div>
          <div>
            <dt className="text-xs text-white/45">Username</dt>
            <dd>{data.profile.username || "—"}</dd>
          </div>
          <div>
            <dt className="text-xs text-white/45">Phone</dt>
            <dd>{data.profile.phone || "—"}</dd>
          </div>
          <div>
            <dt className="text-xs text-white/45">Account code</dt>
            <dd>{data.accountCode}</dd>
          </div>
          <div>
            <dt className="text-xs text-white/45">Country</dt>
            <dd>{data.profile.country || "—"}</dd>
          </div>
        </dl>
      </section>

      <section className="rounded-2xl border border-white/10 bg-[#161616] p-4 sm:p-5">
        <h2 className="font-display text-2xl">Security</h2>
        <div className="mt-4">
          <UserButton />
        </div>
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

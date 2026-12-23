import { verificationLabel } from "@/lib/dashboard-math";
import { useCustomerDashboard } from "@/lib/use-customer-dashboard";

export function CustomerSupport() {
  const { data, error, loading } = useCustomerDashboard();

  if (loading && !data) return <p className="text-sm text-white/60">Loading support…</p>;
  if (error && !data) return <p className="text-sm text-down">{error}</p>;
  if (!data) return null;

  const badge = verificationLabel(data.emailVerified, data.accountStatus);

  return (
    <div className="grid gap-5">
      <section className="rounded-[1.6rem] bg-[#1c1c1c] px-5 py-6">
        <p className="text-xs tracking-[0.22em] text-white/55 uppercase">Support</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">How can we help?</h1>
        <p className="mt-2 text-sm text-white/60">
          Account {data.accountCode} · {badge}
        </p>
      </section>
      <section className="grid gap-3 lg:grid-cols-2">
        {[
          ["Wallets", "Demo cash is virtual. The real wallet starts empty until you deposit funds. The two books never mix."],
          ["Verification", data.emailVerified ? "This email is verified on your account record." : "Verify the email on this account before signing in again."],
          ["Trading Desk", "Open Trading Accounts, then Trade demo or Trade real to place orders on that wallet."],
          ["Signals", "Forex Signals lists the open desk signals available to your account under your referrer rules."],
        ].map(([title, body]) => (
          <article key={title} className="rounded-2xl border border-white/10 bg-[#161616] p-5">
            <h2 className="font-display text-2xl">{title}</h2>
            <p className="mt-2 text-sm text-white/60">{body}</p>
          </article>
        ))}
      </section>
    </div>
  );
}

import { useEffect, useState, type FormEvent } from "react";
import { Link, Navigate } from "@tanstack/react-router";
import { getAdminDirectory, getAdminDirectoryDetail } from "@/lib/admin-clients.functions";
import type { AdminDirectoryEntry, TechnicianDirectory } from "@/lib/admin-clients.server";
import { createAdmin, getViewer, sendAdminCode, setRole } from "@/lib/orders.functions";
import { createReferrerCode, updateReferrerCode } from "@/lib/rules.functions";
import { saveAdminPaymentAccount } from "@/lib/finance.functions";
import { ReferrerCodeInput } from "@/components/referrer-code-input";
import type { Viewer } from "@/lib/orders.types";
import { roleLabel } from "@/lib/role-labels";

function messageOf(error: unknown) {
  return error instanceof Error && error.message ? error.message : "Something went wrong.";
}

export function ManageAdminsPage() {
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [directory, setDirectory] = useState<TechnicianDirectory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [adminEmail, setAdminEmail] = useState("");
  const [adminName, setAdminName] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [adminCode, setAdminCode] = useState("");
  const [adminVerifyCode, setAdminVerifyCode] = useState("");
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminCodeSent, setAdminCodeSent] = useState(false);
  const [adminCodeBusy, setAdminCodeBusy] = useState(false);
  const [adminPreviewCode, setAdminPreviewCode] = useState<string | null>(null);

  async function reload() {
    setDirectory(await getAdminDirectory());
  }

  useEffect(() => {
    void getViewer()
      .then(setViewer)
      .catch(() => setViewer(null));
    void reload().catch((caught) => setError(messageOf(caught)));
  }, []);

  if (viewer && viewer.role !== "technician") return <Navigate to="/admin" />;

  async function sendCode() {
    setAdminCodeBusy(true);
    setError(null);
    try {
      const result = await sendAdminCode({ data: { email: adminEmail } });
      setAdminCodeSent(true);
      setAdminPreviewCode(result.previewCode);
      setFlash(result.message);
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setAdminCodeBusy(false);
    }
  }

  async function create(event: FormEvent) {
    event.preventDefault();
    setAdminBusy(true);
    setError(null);
    try {
      const result = await createAdmin({
        data: {
          email: adminEmail,
          name: adminName,
          password: adminPassword,
          referrerCode: adminCode,
          verificationCode: adminVerifyCode,
        },
      });
      setFlash(result.message);
      setAdminEmail("");
      setAdminName("");
      setAdminPassword("");
      setAdminCode("");
      setAdminVerifyCode("");
      setAdminCodeSent(false);
      setAdminPreviewCode(null);
      await reload();
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setAdminBusy(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-5 sm:px-6">
      <p className="text-xs font-medium tracking-widest text-primary uppercase">TwinkleTechnician</p>
      <h1 className="font-display text-3xl">Manage Admins</h1>
      <p className="text-sm text-muted">
        Create and manage Admin accounts. Each Admin owns a referrer code. Clients use that Admin code at registration and do not receive a referrer code of their own.
      </p>
      {error && <p className="text-sm text-down">{error}</p>}
      {flash && <p className="text-sm text-up">{flash}</p>}

      <section className="rounded-2xl border border-border bg-surface p-4">
        <h2 className="font-display text-xl">Create Admin</h2>
        <p className="mt-1 text-sm text-muted">Send a 6-digit verification code to the Admin email, then enter that code before the account is created.</p>
        <form onSubmit={(event) => void create(event)} className="mt-4 grid gap-2 sm:grid-cols-2">
          <input value={adminName} onChange={(e) => setAdminName(e.target.value)} placeholder="Admin name" className="h-11 rounded-xl border border-border bg-surface-2 px-3" required />
          <input
            type="email"
            value={adminEmail}
            onChange={(e) => {
              setAdminEmail(e.target.value);
              setAdminCodeSent(false);
              setAdminPreviewCode(null);
            }}
            placeholder="Admin email"
            className="h-11 rounded-xl border border-border bg-surface-2 px-3"
            required
          />
          <input type="password" value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} placeholder="Temporary password" minLength={8} className="h-11 rounded-xl border border-border bg-surface-2 px-3" required />
          <ReferrerCodeInput value={adminCode} onChange={setAdminCode} placeholder="Admin referrer code (e.g. ADMIN01)" className="h-11 rounded-xl border border-border bg-surface-2 px-3" required />
          <input
            value={adminVerifyCode}
            onChange={(e) => setAdminVerifyCode(e.target.value.replace(/\D+/g, "").slice(0, 6))}
            placeholder="6-digit verification code"
            inputMode="numeric"
            autoComplete="one-time-code"
            className="h-11 rounded-xl border border-border bg-surface-2 px-3 sm:col-span-2"
            required
          />
          <button type="button" disabled={adminCodeBusy || !adminEmail} onClick={() => void sendCode()} className="h-11 rounded-xl border border-border text-sm disabled:opacity-40">
            {adminCodeBusy ? "Sending…" : adminCodeSent ? "Resend code" : "Send verification code"}
          </button>
          <button type="submit" disabled={adminBusy} className="h-11 rounded-xl bg-primary font-medium text-primary-fg disabled:opacity-40">
            {adminBusy ? "Creating…" : "Create Admin"}
          </button>
        </form>
        {adminPreviewCode && (
          <p className="mt-3 text-sm text-muted">
            Preview code for {adminEmail.trim().toLowerCase()}: <span className="font-medium text-fg">{adminPreviewCode}</span>
          </p>
        )}
      </section>

      <section className="rounded-2xl border border-border bg-surface p-4">
        <h2 className="font-display text-xl">Admins</h2>
        {!directory ? (
          <p className="mt-3 text-sm text-muted">Loading Admins…</p>
        ) : directory.admins.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No Admin accounts yet.</p>
        ) : (
          <ul className="mt-3 grid gap-3">
            {directory.admins.map((admin) => (
              <li key={admin.userId} className="rounded-xl border border-border bg-surface-2 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-medium">{admin.name}</p>
                    <p className="text-xs text-muted">{admin.email || "No email"}</p>
                    <p className="mt-1 text-xs text-muted">
                      Admin referrer {admin.referrerCodes.join(", ") || "none"} · {admin.customerCount} Client{admin.customerCount === 1 ? "" : "s"}
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      {admin.emailVerified ? "Email verified" : "Needs verification"} · {roleLabel(admin.role)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Link
                      to="/admin/clients"
                      search={{ admin: admin.userId }}
                      className="inline-flex h-11 items-center rounded-xl border border-border px-3 text-sm"
                    >
                      View Clients
                    </Link>
                    <Link
                      to="/admin/admins/$adminId"
                      params={{ adminId: admin.userId }}
                      className="inline-flex h-11 items-center rounded-xl bg-primary px-3 text-sm font-medium text-primary-fg"
                    >
                      Manage Admin
                    </Link>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

export function ManageAdminDetailPage({ adminId }: { adminId: string }) {
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [admin, setAdmin] = useState<AdminDirectoryEntry | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [newCode, setNewCode] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [label, setLabel] = useState("");
  const [details, setDetails] = useState("");
  const [roleBusy, setRoleBusy] = useState(false);

  async function reload() {
    setAdmin(await getAdminDirectoryDetail({ data: { adminUserId: adminId } }));
  }

  useEffect(() => {
    void getViewer()
      .then(setViewer)
      .catch(() => setViewer(null));
    void reload().catch((caught) => setError(messageOf(caught)));
  }, [adminId]);

  if (viewer && viewer.role !== "technician") return <Navigate to="/admin" />;

  async function addCode(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await createReferrerCode({ data: { adminUserId: adminId, code: newCode } });
      setNewCode("");
      setFlash("Admin referrer code added.");
      await reload();
    } catch (caught) {
      setError(messageOf(caught));
    }
  }

  async function saveWallet(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const fd = new FormData(event.currentTarget);
    try {
      await updateReferrerCode({
        data: {
          id,
          walletAddress: String(fd.get("walletAddress") ?? ""),
          walletType: String(fd.get("walletType") ?? ""),
        },
      });
      setFlash("Admin deposit wallet details saved.");
      await reload();
    } catch (caught) {
      setError(messageOf(caught));
    }
  }

  async function savePayment(event: FormEvent) {
    event.preventDefault();
    try {
      await saveAdminPaymentAccount({ data: { currency, label, details, adminUserId: adminId } });
      setLabel("");
      setDetails("");
      setFlash("Admin payment account saved.");
      await reload();
    } catch (caught) {
      setError(messageOf(caught));
    }
  }

  async function changeRole(role: "admin" | "client") {
    setRoleBusy(true);
    try {
      await setRole({ data: { userId: adminId, role } });
      setFlash(role === "admin" ? "Admin role kept." : "Admin changed to Client.");
      if (role === "client") return;
      await reload();
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setRoleBusy(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-5 sm:px-6">
      <Link to="/admin/admins" className="text-sm text-primary">
        ← Back to Manage Admins
      </Link>
      <p className="text-xs font-medium tracking-widest text-primary uppercase">TwinkleTechnician</p>
      <h1 className="font-display text-3xl">{admin?.name ?? "Admin"}</h1>
      {error && <p className="text-sm text-down">{error}</p>}
      {flash && <p className="text-sm text-up">{flash}</p>}
      {!admin ? (
        <p className="text-sm text-muted">Loading Admin…</p>
      ) : (
        <>
          <section className="rounded-2xl border border-border bg-surface p-4">
            <h2 className="font-display text-xl">Admin account</h2>
            <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
              <div><dt className="text-xs text-muted">Email</dt><dd>{admin.email || "—"}</dd></div>
              <div><dt className="text-xs text-muted">Status</dt><dd>{admin.emailVerified ? "Verified" : "Needs verification"}</dd></div>
              <div><dt className="text-xs text-muted">Role</dt><dd>{roleLabel(admin.role)}</dd></div>
              <div><dt className="text-xs text-muted">Linked Clients</dt><dd>{admin.customerCount}</dd></div>
            </dl>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link to="/admin/clients" search={{ admin: admin.userId }} className="inline-flex h-11 items-center rounded-xl bg-primary px-3 text-sm font-medium text-primary-fg">
                View this Admin’s Clients
              </Link>
              <button type="button" disabled={roleBusy} onClick={() => void changeRole("client")} className="h-11 rounded-xl border border-border px-3 text-sm">
                Change role to Client
              </button>
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-surface p-4">
            <h2 className="font-display text-xl">Admin referrer codes</h2>
            <p className="mt-1 text-sm text-muted">These codes belong to this Admin. Clients enter one of them at registration.</p>
            <ul className="mt-3 grid gap-2">
              {admin.referrerCodes.length === 0 && <li className="text-sm text-muted">No Admin referrer code is assigned yet.</li>}
              {admin.referrerCodes.map((code) => (
                <li key={code} className="rounded-xl border border-border px-3 py-2 font-medium tracking-wide">{code}</li>
              ))}
            </ul>
            <form onSubmit={(event) => void addCode(event)} className="mt-3 flex flex-col gap-2 sm:flex-row">
              <ReferrerCodeInput value={newCode} onChange={setNewCode} placeholder="New Admin referrer code" className="h-11 flex-1 rounded-xl border border-border bg-surface-2 px-3" />
              <button type="submit" className="h-11 rounded-xl bg-primary px-4 text-sm font-medium text-primary-fg">Add referrer code</button>
            </form>
          </section>

          <section className="rounded-2xl border border-border bg-surface p-4">
            <h2 className="font-display text-xl">Admin payment and deposit accounts</h2>
            {admin.paymentAccounts.length === 0 ? (
              <p className="mt-2 text-sm text-muted">No payment account is saved for this Admin yet.</p>
            ) : (
              <ul className="mt-3 grid gap-2">
                {admin.paymentAccounts.map((account) => (
                  <li key={account.id} className="rounded-xl border border-border p-3 text-sm">
                    <p className="font-medium">{account.currency} · {account.label}</p>
                    <p className="text-muted">{account.details}</p>
                  </li>
                ))}
              </ul>
            )}
            <form onSubmit={(event) => void savePayment(event)} className="mt-3 grid gap-2">
              <input value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} className="h-11 rounded-xl border border-border bg-surface-2 px-3" />
              <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Label" className="h-11 rounded-xl border border-border bg-surface-2 px-3" />
              <textarea value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Bank, wallet, or payment instructions" className="min-h-20 rounded-xl border border-border bg-surface-2 px-3 py-2" />
              <button type="submit" className="h-11 rounded-xl bg-primary text-sm font-medium text-primary-fg">Save Admin payment details</button>
            </form>
            <p className="mt-4 text-sm text-muted">Funding wallet details stored on each Admin referrer code:</p>
            <ReferrerWalletForms adminUserId={admin.userId} onSave={saveWallet} />
          </section>
        </>
      )}
    </main>
  );
}

function ReferrerWalletForms({
  adminUserId,
  onSave,
}: {
  adminUserId: string;
  onSave: (event: FormEvent<HTMLFormElement>, id: string) => Promise<void>;
}) {
  const [rows, setRows] = useState<Array<{ id: string; code: string; walletAddress: string | null; walletType: string | null }>>([]);

  useEffect(() => {
    void import("@/lib/rules.functions").then(({ listReferrerCodes }) =>
      listReferrerCodes().then((codes) => setRows(codes.filter((row) => row.adminUserId === adminUserId))),
    );
  }, [adminUserId]);

  if (rows.length === 0) return <p className="mt-2 text-sm text-muted">No Admin referrer wallet rows yet.</p>;
  return (
    <ul className="mt-3 grid gap-3">
      {rows.map((row) => (
        <li key={row.id} className="rounded-xl border border-border p-3">
          <p className="font-medium tracking-wide">{row.code}</p>
          <form onSubmit={(event) => void onSave(event, row.id)} className="mt-3 grid gap-2 sm:grid-cols-2">
            <input name="walletAddress" defaultValue={row.walletAddress ?? ""} placeholder="Funding wallet address" className="h-11 rounded-xl border border-border bg-surface-2 px-3 text-sm" />
            <input name="walletType" defaultValue={row.walletType ?? ""} placeholder="Wallet type (e.g. USDT)" className="h-11 rounded-xl border border-border bg-surface-2 px-3 text-sm" />
            <button type="submit" className="h-11 rounded-xl border border-border text-sm sm:col-span-2">Save wallet details</button>
          </form>
        </li>
      ))}
    </ul>
  );
}

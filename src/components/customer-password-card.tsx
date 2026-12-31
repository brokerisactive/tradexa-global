import { useEffect, useState, type FormEvent } from "react";
import { Copy } from "lucide-react";
import {
  getManagedCustomerPassword,
  sendManagedCustomerPasswordReset,
  setManagedCustomerPassword,
} from "@/lib/customer-password.functions";
import {
  generateStrongPassword,
  loginMethodsLabel,
  passwordActionLabel,
  type CustomerPasswordStatus,
} from "@/lib/customer-password";
import { when } from "@/components/admin-shell";

function messageOf(error: unknown) {
  return error instanceof Error && error.message ? error.message : "Something went wrong.";
}

export function CustomerPasswordCard({ clientId }: { clientId: string }) {
  const [status, setStatus] = useState<CustomerPasswordStatus | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [requireChange, setRequireChange] = useState(true);
  const [revokeSessions, setRevokeSessions] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function load() {
    setStatus(await getManagedCustomerPassword({ data: { clientId } }));
  }

  useEffect(() => {
    void load().catch((caught) => setError(messageOf(caught)));
  }, [clientId]);

  function generate() {
    const next = generateStrongPassword();
    setPassword(next);
    setConfirm(next);
    setShow(true);
    setCopied(false);
  }

  async function copyPassword() {
    if (!password) return;
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setFlash(null);
    try {
      const next = await setManagedCustomerPassword({
        data: {
          clientId,
          password,
          confirmPassword: confirm,
          requireChangeAtNextLogin: requireChange,
          revokeSessions,
        },
      });
      setStatus(next);
      setFlash("Password updated. The customer was emailed a notice that support changed it.");
      setPassword("");
      setConfirm("");
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  }

  async function sendReset() {
    setBusy(true);
    setError(null);
    setFlash(null);
    try {
      const next = await sendManagedCustomerPasswordReset({ data: { clientId } });
      setStatus(next);
      setFlash("Password reset email sent.");
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-4 rounded-2xl border border-border bg-surface p-4">
      <h2 className="font-display text-xl">Password</h2>
      <p className="mt-1 text-sm text-muted">
        Existing passwords cannot be viewed. They are stored hashed, so support can only set a new one or send a reset link.
      </p>
      {error && <p className="mt-3 text-sm text-down">{error}</p>}
      {flash && <p className="mt-3 text-sm text-up">{flash}</p>}
      {!status ? (
        <p className="mt-3 text-sm text-muted">Loading password details…</p>
      ) : (
        <>
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-muted">Sign-in methods</dt>
              <dd>{loginMethodsLabel(status)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Last changed by staff</dt>
              <dd>{status.lastChangedByStaffAt ? when(status.lastChangedByStaffAt) : "Never"}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Must change at next login</dt>
              <dd>{status.mustChangePassword ? "Yes" : "No"}</dd>
            </div>
          </dl>

          <form onSubmit={(event) => void submit(event)} className="mt-4 grid gap-3">
            <p className="text-sm font-medium">Set new password</p>
            <label className="grid gap-1 text-xs text-muted">
              New password
              <span className="relative">
                <input
                  type={show ? "text" : "password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  minLength={8}
                  autoComplete="new-password"
                  className="h-11 w-full rounded-xl border border-border bg-surface-2 px-3 pr-16 text-sm text-fg outline-none focus:border-primary"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShow((value) => !value)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted"
                >
                  {show ? "Hide" : "Show"}
                </button>
              </span>
            </label>
            <label className="grid gap-1 text-xs text-muted">
              Confirm password
              <input
                type={show ? "text" : "password"}
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                minLength={8}
                autoComplete="new-password"
                className="h-11 rounded-xl border border-border bg-surface-2 px-3 text-sm text-fg outline-none focus:border-primary"
                required
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={generate} className="h-11 rounded-xl border border-border px-3 text-sm">
                Generate strong password
              </button>
              <button
                type="button"
                onClick={() => void copyPassword()}
                disabled={!password}
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-border px-3 text-sm disabled:opacity-40"
              >
                <Copy className="size-4" />
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={requireChange}
                onChange={(event) => setRequireChange(event.target.checked)}
              />
              Require password change at next login
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={revokeSessions}
                onChange={(event) => setRevokeSessions(event.target.checked)}
              />
              Sign out of all devices
            </label>
            <button type="submit" disabled={busy} className="h-11 rounded-xl bg-primary font-medium text-primary-fg disabled:opacity-40">
              {busy ? "Saving…" : "Set new password"}
            </button>
          </form>

          <div className="mt-4 border-t border-border pt-4">
            <p className="text-sm font-medium">Send password reset email</p>
            <p className="mt-1 text-sm text-muted">Sends the customer the normal reset link. The email does not include a password.</p>
            <button
              type="button"
              disabled={busy || !status.email}
              onClick={() => void sendReset()}
              className="mt-3 h-11 rounded-xl border border-border px-3 text-sm disabled:opacity-40"
            >
              Send password reset email
            </button>
          </div>

          <div className="mt-4 border-t border-border pt-4">
            <p className="text-sm font-medium">Recent password actions</p>
            {status.history.length === 0 ? (
              <p className="mt-2 text-sm text-muted">No password actions yet.</p>
            ) : (
              <ul className="mt-2 grid gap-2 text-sm">
                {status.history.map((row) => (
                  <li key={row.id} className="text-muted">
                    {passwordActionLabel(row.action)} · {row.actorName} · {when(row.createdAt)}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}

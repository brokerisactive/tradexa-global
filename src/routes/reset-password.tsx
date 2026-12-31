import { useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { authClient } from "@/lib/auth/client";

export const Route = createFileRoute("/reset-password")({
  validateSearch: (search: Record<string, unknown>): { token?: string; error?: string } => ({
    token: typeof search.token === "string" ? search.token : undefined,
    error: typeof search.error === "string" ? search.error : undefined,
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const { token, error: tokenError } = Route.useSearch();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(tokenError === "INVALID_TOKEN" ? "That reset link is invalid or expired." : null);
  const [done, setDone] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!token) {
      setError("That reset link is invalid or expired.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await authClient.resetPassword({ newPassword: password, token });
      if (result.error) throw new Error(result.error.message || "Could not reset the password.");
      setDone(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not reset the password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-black px-4 py-10">
      <div className="grid w-full max-w-sm gap-3 rounded-2xl border border-border bg-surface p-5">
        <h1 className="font-display text-3xl">Reset password</h1>
        {done ? (
          <>
            <p className="text-sm text-muted">Your password was updated. Sign in with the new password.</p>
            <Link to="/login" className="inline-flex h-11 items-center justify-center rounded-xl bg-primary font-medium text-primary-fg">
              Sign in
            </Link>
          </>
        ) : (
          <form onSubmit={(event) => void submit(event)} className="grid gap-3">
            <label className="grid gap-1 text-xs text-muted">
              New password
              <span className="relative">
                <input
                  type={show ? "text" : "password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  minLength={8}
                  className="h-11 w-full rounded-xl border border-border bg-surface-2 px-3 pr-16 outline-none focus:border-primary"
                  required
                />
                <button type="button" onClick={() => setShow((value) => !value)} className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted">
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
                className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary"
                required
              />
            </label>
            {error && <p className="text-sm text-down">{error}</p>}
            <button type="submit" disabled={busy || !token} className="h-11 rounded-xl bg-primary font-medium text-primary-fg disabled:opacity-40">
              {busy ? "Saving…" : "Save new password"}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}

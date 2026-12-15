import { useEffect, useState, type FormEvent } from "react";
import { GROK_PROVIDERS, authClient, signIn } from "@/lib/auth/client";
import { peekVerifyLink } from "@/lib/auth/verify.functions";

const PENDING_KEY = "tradexa-verify-email";

export function LoginCard({
  initialMode = "in",
  compact = false,
}: {
  initialMode?: "in" | "up";
  compact?: boolean;
}) {
  const [mode, setMode] = useState<"in" | "up">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingEmail, setPendingEmail] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(PENDING_KEY);
    } catch {
      return null;
    }
  });
  const [verifyLink, setVerifyLink] = useState<string | null>(null);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (!pendingEmail) return;
    void peekVerifyLink({ data: { email: pendingEmail } })
      .then((peeked) => setVerifyLink(peeked.link))
      .catch(() => undefined);
  }, [pendingEmail]);

  async function holdForVerify(address: string) {
    const next = address.trim().toLowerCase();
    try {
      sessionStorage.setItem(PENDING_KEY, next);
    } catch {
      /* storage unavailable */
    }
    setPendingEmail(next);
    const peeked = await peekVerifyLink({ data: { email: next } }).catch(() => null);
    setVerifyLink(peeked?.link ?? null);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "up") {
        const result = await authClient.signUp.email({
          name: name.trim(),
          email: email.trim(),
          password,
        });
        if (result.error) throw new Error(result.error.message || "Could not create that account.");
        await holdForVerify(email.trim());
      } else {
        const result = await authClient.signIn.email({
          email: email.trim(),
          password,
          callbackURL: "/desk",
        });
        if (result.error) {
          const message = result.error.message || "Those details did not match.";
          if (/verif/i.test(message)) {
            await holdForVerify(email.trim());
            throw new Error("Verify that email before signing in.");
          }
          throw new Error(message);
        }
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    if (!pendingEmail) return;
    setBusy(true);
    setError(null);
    try {
      await authClient.sendVerificationEmail({ email: pendingEmail, callbackURL: "/desk" });
      await holdForVerify(pendingEmail);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not resend.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`w-full rounded-2xl border border-border bg-surface p-5 ${compact ? "" : "max-w-sm"}`}>
      {!compact && (
        <div className="mb-4">
          <img src="/logo.png" alt="Tradexa Global" className="h-16 w-auto max-w-full object-contain" />
          <h1 className="mt-3 font-display text-3xl leading-none">
            {mode === "up" ? "Open an account" : "Sign in"}
          </h1>
        </div>
      )}
      <div className="grid gap-2">
        {GROK_PROVIDERS.map((provider) => (
          <button
            key={provider.providerId}
            type="button"
            onClick={() => {
              void signIn(provider.providerId, { callbackURL: "/desk" });
            }}
            className="h-11 rounded-xl border border-border text-sm hover:bg-surface-2"
          >
            Continue with {provider.label}
          </button>
        ))}
      </div>
      <form onSubmit={(event) => void submit(event)} className="mt-4 grid gap-2">
        {pendingEmail ? (
          <div className="grid gap-3">
            <p className="text-sm">
              Confirm <span className="font-medium">{pendingEmail}</span> before the desk opens.
            </p>
            {verifyLink ? (
              <a
                href={verifyLink}
                className="inline-flex h-11 items-center justify-center rounded-xl bg-primary px-4 text-sm font-medium text-primary-fg"
              >
                Open verification link
              </a>
            ) : (
              <p className="text-sm text-muted">Check that inbox for the Tradexa Global link.</p>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => void resend()}
              className="h-11 rounded-xl border border-border text-sm disabled:opacity-40"
            >
              {busy ? "Sending…" : "Resend link"}
            </button>
            {error && <p className="text-sm text-down">{error}</p>}
          </div>
        ) : (
          <>
            {mode === "up" && (
              <>
                <label className="text-xs text-muted" htmlFor="account-name">
                  Name
                </label>
                <input
                  id="account-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary"
                  required
                />
              </>
            )}
            <label className="text-xs text-muted" htmlFor="account-email">
              Email
            </label>
            <input
              id="account-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary"
              required
            />
            <label className="text-xs text-muted" htmlFor="account-password">
              Password
            </label>
            <input
              id="account-password"
              type="password"
              autoComplete={mode === "up" ? "new-password" : "current-password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              minLength={8}
              className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary"
              required
            />
            {error && <p className="text-sm text-down">{error}</p>}
            <button
              type="submit"
              disabled={busy}
              className="mt-1 h-11 rounded-xl bg-primary font-medium text-primary-fg disabled:opacity-40"
            >
              {busy ? "Working…" : mode === "up" ? "Create account" : "Sign in"}
            </button>
          </>
        )}
      </form>
      {!pendingEmail && (
        <button
          type="button"
          onClick={() => {
            setMode((current) => (current === "in" ? "up" : "in"));
            setError(null);
          }}
          className="mt-3 text-sm text-muted hover:text-fg"
        >
          {mode === "up" ? "Already have an account? Sign in" : "New here? Create an account"}
        </button>
      )}
    </div>
  );
}

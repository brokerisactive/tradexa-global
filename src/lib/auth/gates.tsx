import { useEffect, useState, useSyncExternalStore, type ReactNode, type FormEvent } from "react";
import { Navigate } from "@tanstack/react-router";
import { authClient, authEnabled, signIn, signOut } from "./client";
import { getGoogleSignInEnabled } from "./login.functions";
import { hasGateSessionMarker } from "./gate-session-marker";
import { resolveSignInGateState } from "./sign-in-gate";
import { useCurrentUser, useCurrentUserState } from "./use-current-user";

const subscribeToNothing = () => () => {};
const noGateSessionOnServer = () => false;

export const SIGN_IN_PATH = "/login";

export function SignedIn({ children }: { children: ReactNode }) {
  const { user } = useCurrentUserState();
  return user ? <>{children}</> : null;
}

export function SignedOut({ children }: { children: ReactNode }) {
  const { user, isPending } = useCurrentUserState();
  if (isPending || user) return null;
  return <>{children}</>;
}

export function RedirectToSignIn({ to = SIGN_IN_PATH }: { to?: string }) {
  return <Navigate to={to} />;
}

export function SignInGate({
  children,
  fallback,
}: {
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const { user, isPending } = useCurrentUserState();
  const state = resolveSignInGateState({ isPending, hasUser: user !== null });
  if (state === "pending") return null;
  if (state === "signed_in") return <>{children}</>;
  return <>{fallback ?? <SignInButtons />}</>;
}

export function SignInButtons() {
  const [googleEnabled, setGoogleEnabled] = useState(false);
  useEffect(() => {
    let live = true;
    void getGoogleSignInEnabled()
      .then((result) => {
        if (live) setGoogleEnabled(Boolean(result.enabled));
      })
      .catch(() => {
        if (live) setGoogleEnabled(false);
      });
    return () => {
      live = false;
    };
  }, []);
  if (!googleEnabled) return null;
  return (
    <div className="flex w-full max-w-sm flex-col gap-2">
      <button
        type="button"
        onClick={() => signIn("google", { callbackURL: "/" })}
        className="w-full cursor-pointer rounded-md border border-neutral-300 px-4 py-2 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-900"
      >
        Continue with Google
      </button>
    </div>
  );
}

function ChangePasswordForm({ onClose }: { onClose: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (next.length < 8) {
      setError("New password must be at least 8 characters.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { error: err } = await authClient.changePassword({
        currentPassword: current,
        newPassword: next,
        revokeOtherSessions: true,
      });
      if (err) throw new Error(err.message || "Could not change password.");
      setDone(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not change password.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="rounded-xl border border-border bg-surface p-4 text-sm">
        <p>Password updated. You can close this.</p>
        <button type="button" onClick={onClose} className="mt-3 h-9 rounded-lg bg-primary px-3 text-primary-fg">Close</button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="rounded-xl border border-border bg-surface p-4 grid gap-2 text-sm">
      <p className="font-medium">Change password</p>
      <input type="password" placeholder="Current password" value={current} onChange={(e) => setCurrent(e.target.value)} className="h-10 rounded-lg border border-border bg-surface-2 px-3" required />
      <input type="password" placeholder="New password" value={next} onChange={(e) => setNext(e.target.value)} className="h-10 rounded-lg border border-border bg-surface-2 px-3" required />
      {error && <p className="text-down text-xs">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="h-9 flex-1 rounded-lg bg-primary text-primary-fg disabled:opacity-40">{busy ? "Saving…" : "Update password"}</button>
        <button type="button" onClick={onClose} className="h-9 rounded-lg border border-border px-3">Cancel</button>
      </div>
    </form>
  );
}

export function UserButton() {
  const user = useCurrentUser();
  const [signingOut, setSigningOut] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const gateSession = useSyncExternalStore(
    subscribeToNothing,
    hasGateSessionMarker,
    noGateSessionOnServer,
  );
  if (!user) return null;
  const label = user.displayName ?? user.primaryEmail ?? "Account";
  return (
    <div className="relative flex items-center gap-2">
      {user.profileImageUrl ? (
        <img src={user.profileImageUrl} alt="" className="h-8 w-8 rounded-full object-cover" />
      ) : (
        <span className="grid h-8 w-8 place-items-center rounded-full bg-black/10 text-sm font-medium dark:bg-white/20">
          {label.charAt(0).toUpperCase()}
        </span>
      )}
      <span className="text-sm font-medium">{label}</span>
      {authEnabled && !gateSession && (
        <>
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            className="cursor-pointer text-sm underline-offset-4 opacity-70 hover:underline"
          >
            Change password
          </button>
          <button
            type="button"
            disabled={signingOut}
            onClick={() => {
              setSigningOut(true);
              void signOut().catch(() => setSigningOut(false));
            }}
            className="cursor-pointer text-sm underline-offset-4 opacity-70 hover:underline disabled:cursor-wait disabled:no-underline"
          >
            {signingOut ? "Signing out…" : "Sign out"}
          </button>
        </>
      )}
      {showPassword && (
        <div className="absolute right-0 top-full z-50 mt-2 w-72">
          <ChangePasswordForm onClose={() => setShowPassword(false)} />
        </div>
      )}
    </div>
  );
}

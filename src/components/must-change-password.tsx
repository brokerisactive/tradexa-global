import { useState, type FormEvent } from "react";
import { finishRequiredPasswordChange } from "@/lib/customer-password.functions";
import { signOut } from "@/lib/auth/client";

function messageOf(error: unknown) {
  return error instanceof Error && error.message ? error.message : "Could not update the password.";
}

export function MustChangePassword({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await finishRequiredPasswordChange({ data: { password, confirmPassword: confirm } });
      onDone();
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-black px-4 py-10 text-white">
      <form onSubmit={(event) => void submit(event)} className="grid w-full max-w-sm gap-3 rounded-2xl border border-white/10 bg-[#161616] p-5">
        <h1 className="text-2xl font-semibold">Choose a new password</h1>
        <p className="text-sm text-white/60">
          Support asked you to set a new password before using the portal. Existing passwords cannot be viewed.
        </p>
        <label className="grid gap-1 text-xs text-white/55">
          New password
          <span className="relative">
            <input
              type={show ? "text" : "password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              minLength={8}
              autoComplete="new-password"
              className="h-11 w-full rounded-xl border border-white/15 bg-black px-3 pr-16"
              required
            />
            <button type="button" onClick={() => setShow((value) => !value)} className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-white/55">
              {show ? "Hide" : "Show"}
            </button>
          </span>
        </label>
        <label className="grid gap-1 text-xs text-white/55">
          Confirm password
          <input
            type={show ? "text" : "password"}
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            minLength={8}
            autoComplete="new-password"
            className="h-11 rounded-xl border border-white/15 bg-black px-3"
            required
          />
        </label>
        {error && <p className="text-sm text-down">{error}</p>}
        <button type="submit" disabled={busy} className="h-11 rounded-xl bg-white font-medium text-black disabled:opacity-40">
          {busy ? "Saving…" : "Save password and continue"}
        </button>
        <button
          type="button"
          className="text-sm text-white/55"
          onClick={() => {
            void signOut("/login");
          }}
        >
          Sign out
        </button>
      </form>
    </main>
  );
}

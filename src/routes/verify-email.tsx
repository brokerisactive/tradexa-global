import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { authClient } from "@/lib/auth/client";
import { resendClientVerification } from "@/lib/auth/verify.functions";
import { verifyErrorMessage } from "@/lib/auth/email-verify-link";
import { useCurrentUserState } from "@/lib/auth/use-current-user";

export const Route = createFileRoute("/verify-email")({
  component: VerifyEmailPage,
  head: () => ({
    meta: [{ title: "Verify email · Tradexa Global" }],
  }),
});

function VerifyEmailPage() {
  const { user, isPending } = useCurrentUserState();
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setErrorCode(params.get("error"));
    const pending = sessionStorage.getItem("tradexa-verify-email");
    if (pending) setEmail(pending);
  }, []);

  useEffect(() => {
    if (!isPending && user && !errorCode) {
      window.location.replace("/dashboard");
    }
  }, [isPending, user]);

  async function resend() {
    if (!email) {
      setNote("Enter the email address that should receive the new link.");
      return;
    }
    setBusy(true);
    setNote(null);
    try {
      await resendClientVerification({ data: { email } });
      setNote("A new verification link is on its way.");
    } catch (caught) {
      setNote(caught instanceof Error ? caught.message : "Could not resend the link.");
    } finally {
      setBusy(false);
    }
  }

  if (!errorCode && (isPending || user)) {
    return (
      <main className="grid min-h-screen place-items-center bg-black px-4 text-white">
        <p className="text-sm text-white/70">Opening your Client Dashboard…</p>
      </main>
    );
  }

  return (
    <main className="grid min-h-screen place-items-center bg-black px-4 py-10 text-white">
      <section className="w-full max-w-md rounded-2xl border border-white/10 bg-[#161616] p-5">
        <h1 className="text-2xl font-semibold">Check your email</h1>
        <p className="mt-3 text-sm text-white/70">{verifyErrorMessage(errorCode)}</p>
        <label className="mt-4 grid gap-1 text-xs text-white/50">
          Email
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="h-11 rounded-xl border border-white/15 bg-black px-3 text-sm text-white"
          />
        </label>
        <button
          type="button"
          disabled={busy}
          onClick={() => void resend()}
          className="mt-3 h-11 w-full rounded-xl bg-white text-sm font-medium text-black disabled:opacity-40"
        >
          {busy ? "Sending…" : "Resend link"}
        </button>
        {note && <p className="mt-3 text-sm text-white/70">{note}</p>}
        <Link to="/login" className="mt-4 inline-block text-sm text-white/60 underline">
          Back to sign in
        </Link>
      </section>
    </main>
  );
}

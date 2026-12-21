import { useEffect, useState, type FormEvent } from "react";
import { GROK_PROVIDERS, authClient, signIn } from "@/lib/auth/client";
import { peekVerifyLink } from "@/lib/auth/verify.functions";

const PENDING_KEY = "tradexa-verify-email";

function generateUsername(first: string, surname: string) {
  const base = (first.slice(0, 4) + surname.slice(0, 4)).toLowerCase().replace(/[^a-z]/g, "") || "user";
  return base + Math.floor(1000 + Math.random() * 9000);
}

export function LoginCard({
  initialMode = "in",
  compact = false,
}: {
  initialMode?: "in" | "up";
  compact?: boolean;
}) {
  const [mode, setMode] = useState<"in" | "up">(initialMode);
  const [step, setStep] = useState<1 | 2 | 3>(1); // 1=details+human, 2=password, 3=done/pending

  const [firstName, setFirstName] = useState("");
  const [surname, setSurname] = useState("");
  const [homeAddress, setHomeAddress] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [country, setCountry] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [humanVerified, setHumanVerified] = useState(false);

  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [identifier, setIdentifier] = useState(""); // email / phone / username for login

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
    setStep(1);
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

  async function continueToPassword(event: FormEvent) {
    event.preventDefault();
    if (!humanVerified) {
      setError("Please verify that you are human.");
      return;
    }
    if (!firstName.trim() || !surname.trim() || !email.trim() || !phone.trim()) {
      setError("Please fill all required fields.");
      return;
    }
    setError(null);
    setStep(2);
  }

  async function createAccount(event: FormEvent) {
    event.preventDefault();
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const username = generateUsername(firstName, surname);
      const fullName = `${firstName.trim()} ${surname.trim()}`;
      const result = await authClient.signUp.email({
        name: fullName,
        email: email.trim(),
        password,
        firstName: firstName.trim(),
        surname: surname.trim(),
        homeAddress: homeAddress.trim(),
        city: city.trim(),
        state: state.trim(),
        country: country.trim(),
        phone: phone.trim(),
        username,
      } as any);
      if (result.error) throw new Error(result.error.message || "Could not create that account.");
      await holdForVerify(email.trim());
      setStep(3);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Sign-up failed.");
    } finally {
      setBusy(false);
    }
  }

  async function login(event: FormEvent) {
    event.preventDefault();
    if (!humanVerified) {
      setError("Please verify that you are human.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // For now treat identifier as email; phone/username resolution can be added via a server lookup.
      const result = await authClient.signIn.email({
        email: identifier.trim(),
        password,
        callbackURL: "/desk",
      });
      if (result.error) {
        const message = result.error.message || "Those details did not match.";
        if (/verif/i.test(message)) {
          await holdForVerify(identifier.trim());
          throw new Error("Verify that email before signing in.");
        }
        throw new Error(message);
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

  if (pendingEmail || step === 3) {
    return (
      <div className={`w-full rounded-2xl border border-border bg-surface p-5 ${compact ? "" : "max-w-sm"}`}>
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
      </div>
    );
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

      {mode === "up" ? (
        step === 1 ? (
          <form onSubmit={continueToPassword} className="mt-4 grid gap-2">
            <label className="text-xs text-muted">First Name</label>
            <input value={firstName} onChange={(e) => setFirstName(e.target.value)} className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary" required />
            <label className="text-xs text-muted">Surname</label>
            <input value={surname} onChange={(e) => setSurname(e.target.value)} className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary" required />
            <label className="text-xs text-muted">Home Address</label>
            <input value={homeAddress} onChange={(e) => setHomeAddress(e.target.value)} className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary" />
            <label className="text-xs text-muted">City</label>
            <input value={city} onChange={(e) => setCity(e.target.value)} className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary" />
            <label className="text-xs text-muted">State/Province</label>
            <input value={state} onChange={(e) => setState(e.target.value)} className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary" />
            <label className="text-xs text-muted">Country</label>
            <input value={country} onChange={(e) => setCountry(e.target.value)} className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary" />
            <label className="text-xs text-muted">Phone number</label>
            <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary" required />
            <label className="text-xs text-muted">Email</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary" required />
            <label className="mt-2 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={humanVerified} onChange={(e) => setHumanVerified(e.target.checked)} />
              Verify that you are human (I am not a robot)
            </label>
            {error && <p className="text-sm text-down">{error}</p>}
            <button type="submit" className="mt-1 h-11 rounded-xl bg-primary font-medium text-primary-fg">Continue</button>
          </form>
        ) : (
          <form onSubmit={createAccount} className="mt-4 grid gap-2">
            <p className="text-sm text-muted">Create a password for {email}</p>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={8}
                className="h-11 w-full rounded-xl border border-border bg-surface-2 px-3 pr-10 outline-none focus:border-primary"
                required
              />
              <button type="button" onClick={() => setShowPassword((v) => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted text-xs">
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
            {error && <p className="text-sm text-down">{error}</p>}
            <button type="submit" disabled={busy} className="mt-1 h-11 rounded-xl bg-primary font-medium text-primary-fg disabled:opacity-40">
              {busy ? "Creating…" : "Create account & send verification"}
            </button>
            <button type="button" onClick={() => setStep(1)} className="text-sm text-muted">Back</button>
          </form>
        )
      ) : (
        <form onSubmit={login} className="mt-4 grid gap-2">
          <label className="text-xs text-muted">Email, phone, or username</label>
          <input value={identifier} onChange={(e) => setIdentifier(e.target.value)} className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary" required />
          <div className="relative">
            <input
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-11 w-full rounded-xl border border-border bg-surface-2 px-3 pr-10 outline-none focus:border-primary"
              required
            />
            <button type="button" onClick={() => setShowPassword((v) => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted text-xs">
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>
          <label className="mt-1 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={humanVerified} onChange={(e) => setHumanVerified(e.target.checked)} />
            Verify that you are human (I am not a robot)
          </label>
          {error && <p className="text-sm text-down">{error}</p>}
          <button type="submit" disabled={busy} className="mt-1 h-11 rounded-xl bg-primary font-medium text-primary-fg disabled:opacity-40">
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </form>
      )}

      {!pendingEmail && step === 1 && (
        <button
          type="button"
          onClick={() => {
            setMode((current) => (current === "in" ? "up" : "in"));
            setError(null);
            setStep(1);
            setHumanVerified(false);
          }}
          className="mt-3 text-sm text-muted hover:text-fg"
        >
          {mode === "up" ? "Already have an account? Sign in" : "New here? Create an account"}
        </button>
      )}
    </div>
  );
}

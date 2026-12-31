import { useEffect, useRef, useState, type FormEvent } from "react";
import { authClient, signIn } from "@/lib/auth/client";
import { correctPendingEmail, peekVerifyLink, resendClientVerification } from "@/lib/auth/verify.functions";
import { verifyRecaptcha } from "@/lib/auth/captcha.functions";
import {
  checkReferrerCode,
  getGoogleSignInEnabled,
  resolveLoginEmail,
  saveSignupReferrer,
} from "@/lib/auth/login.functions";
import { getReferrerCodeExample } from "@/lib/referrer-example.functions";
import { referrerExampleHint } from "@/lib/referrer-example";
import { finishGoogleOnboarding } from "@/lib/auth/onboarding.functions";
import type { OnboardingStatus } from "@/lib/auth/onboarding";
import { isTechnicianIdentity } from "@/lib/technician-identity";
import { AFTER_AUTH_PATH } from "@/lib/post-login";
import { COUNTRY_OPTIONS, findCountry } from "@/lib/currency";
import { applyCountrySelection, applyDialInput } from "@/lib/country-phone";
import { ReferrerCodeInput } from "@/components/referrer-code-input";
import { PhoneCountryCodeInput } from "@/components/phone-country-code-input";
import { normalizeReferrerCode } from "@/lib/referrer-code";
import { VERIFY_CALLBACK_PATH } from "@/lib/auth/email-verify-link";
import {
  dialCodeFieldError,
  INVALID_COUNTRY_CODE_MESSAGE,
  isKnownDialCode,
  localPhoneFromStored,
  normalizeSignupPhone,
  sanitizeDialCodeInput,
  sanitizeLocalPhoneInput,
} from "@/lib/phone";

const PENDING_KEY = "tradexa-verify-email";
const SITE_KEY = import.meta.env.VITE_RECAPTCHA_SITE_KEY || process.env.RECAPTCHA_SITE_KEY || "";

function generateUsername(first: string, surname: string) {
  const base = (first.slice(0, 4) + surname.slice(0, 4)).toLowerCase().replace(/[^a-z]/g, "") || "user";
  return base + Math.floor(1000 + Math.random() * 9000);
}

declare global {
  interface Window {
    grecaptcha?: {
      render: (container: string | HTMLElement, params: { sitekey: string; callback?: (token: string) => void }) => number;
      reset: (widgetId?: number) => void;
      getResponse: (widgetId?: number) => string;
    };
  }
}

export function LoginCard({
  initialMode = "in",
  compact = false,
  onboarding = null,
  onOnboardingFinished,
}: {
  initialMode?: "in" | "up";
  compact?: boolean;
  onboarding?: OnboardingStatus | null;
  onOnboardingFinished?: () => void;
}) {
  const completingGoogle = onboarding?.step === "profile";
  const [mode, setMode] = useState<"in" | "up">(completingGoogle ? "up" : initialMode);
  const [step, setStep] = useState<1 | 2 | 3>(onboarding?.step === "verify_email" ? 3 : 1);

  const [firstName, setFirstName] = useState(onboarding?.firstName ?? "");
  const [surname, setSurname] = useState(onboarding?.surname ?? "");
  const [homeAddress, setHomeAddress] = useState(onboarding?.homeAddress ?? "");
  const [city, setCity] = useState(onboarding?.city ?? "");
  const [state, setState] = useState(onboarding?.state ?? "");
  const [country, setCountry] = useState(findCountry(onboarding?.country)?.name || onboarding?.country || "Nigeria");
  const [phoneCountryCode, setPhoneCountryCode] = useState(
    sanitizeDialCodeInput(onboarding?.phoneCountryCode) || "234",
  );
  const [phone, setPhone] = useState(
    localPhoneFromStored(onboarding?.phone ?? "", sanitizeDialCodeInput(onboarding?.phoneCountryCode) || "234"),
  );
  const [phoneCodeError, setPhoneCodeError] = useState<string | null>(null);
  const [email, setEmail] = useState(onboarding?.email ?? "");
  const [referrerCode, setReferrerCode] = useState(normalizeReferrerCode(onboarding?.referrerCode));
  const [referrerError, setReferrerError] = useState<string | null>(null);
  const [referrerExample, setReferrerExample] = useState<string | null>(null);

  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [identifier, setIdentifier] = useState("");
  const [fixEmail, setFixEmail] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forgot, setForgot] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [pendingEmail, setPendingEmail] = useState<string | null>(() => {
    if (onboarding?.step === "verify_email") return onboarding.email;
    try {
      return sessionStorage.getItem(PENDING_KEY);
    } catch {
      return null;
    }
  });
  const [verifyLink, setVerifyLink] = useState<string | null>(null);
  const [googleEnabled, setGoogleEnabled] = useState(false);

  const captchaRef = useRef<HTMLDivElement>(null);
  const referrerRef = useRef<HTMLInputElement>(null);
  const widgetId = useRef<number | null>(null);
  const showCaptcha = Boolean(SITE_KEY) && (step === 2 || mode === "in" || forgot);

  useEffect(() => {
    if (completingGoogle) {
      setMode("up");
      setStep(1);
      return;
    }
    setMode(initialMode);
    setStep(onboarding?.step === "verify_email" ? 3 : 1);
  }, [initialMode, completingGoogle, onboarding?.step]);

  useEffect(() => {
    if (!onboarding) return;
    setFirstName(onboarding.firstName);
    setSurname(onboarding.surname);
    setHomeAddress(onboarding.homeAddress);
    setCity(onboarding.city);
    setState(onboarding.state);
    if (onboarding.country) setCountry(findCountry(onboarding.country)?.name || onboarding.country);
    const nextDial = sanitizeDialCodeInput(onboarding.phoneCountryCode) || "234";
    if (onboarding.phoneCountryCode) setPhoneCountryCode(nextDial);
    setPhone(localPhoneFromStored(onboarding.phone, nextDial));
    setEmail(onboarding.email);
    setReferrerCode(normalizeReferrerCode(onboarding.referrerCode));
    if (onboarding.step === "verify_email") {
      setPendingEmail(onboarding.email);
      setStep(3);
    }
  }, [onboarding]);

  useEffect(() => {
    const fromUrl = normalizeReferrerCode(new URLSearchParams(window.location.search).get("ref"));
    if (fromUrl) setReferrerCode((current) => current || fromUrl);
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.title = mode === "up" || completingGoogle ? "Open an account · Tradexa Global" : "Sign in · Tradexa Global";
  }, [mode, completingGoogle]);

  useEffect(() => {
    let live = true;
    void getReferrerCodeExample()
      .then((result) => {
        if (live) setReferrerExample(result.example);
      })
      .catch(() => {
        if (live) setReferrerExample(null);
      });
    return () => {
      live = false;
    };
  }, []);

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

  useEffect(() => {
    if (!pendingEmail) return;
    void peekVerifyLink({ data: { email: pendingEmail } })
      .then((peeked) => setVerifyLink(peeked.link))
      .catch(() => undefined);
  }, [pendingEmail]);

  useEffect(() => {
    widgetId.current = null;
    if (!showCaptcha || !captchaRef.current) return;

    let cancelled = false;

    function tryRender() {
      if (cancelled || !captchaRef.current || widgetId.current != null) return;
      if (window.grecaptcha && typeof window.grecaptcha.render === "function") {
        try {
          widgetId.current = window.grecaptcha.render(captchaRef.current, { sitekey: SITE_KEY });
        } catch {
          /* already rendered or container issue */
        }
        return;
      }
      window.setTimeout(tryRender, 300);
    }

    const scriptId = "recaptcha-script";
    if (!document.getElementById(scriptId)) {
      const script = document.createElement("script");
      script.id = scriptId;
      script.src = "https://www.google.com/recaptcha/api.js?render=explicit";
      script.async = true;
      script.defer = true;
      script.onload = () => tryRender();
      document.head.appendChild(script);
    } else {
      tryRender();
    }

    return () => {
      cancelled = true;
      if (widgetId.current != null && window.grecaptcha) {
        try {
          window.grecaptcha.reset(widgetId.current);
        } catch {
          /* ignore */
        }
      }
    };
  }, [showCaptcha, mode, step, completingGoogle, forgot]);

  async function getCaptchaToken(): Promise<string> {
    if (!SITE_KEY) return "dev-bypass";
    if (!window.grecaptcha || widgetId.current == null) {
      throw new Error("reCAPTCHA is still loading. Please wait a moment and try again.");
    }
    const token = window.grecaptcha.getResponse(widgetId.current);
    if (!token) throw new Error("Please complete the reCAPTCHA verification.");
    return token;
  }

  async function holdForVerify(address: string) {
    const next = address.trim().toLowerCase();
    try {
      sessionStorage.setItem(PENDING_KEY, next);
    } catch {
      /* storage unavailable */
    }
    setPendingEmail(next);
    setFixEmail(next);
    const peeked = await peekVerifyLink({ data: { email: next } }).catch(() => null);
    setVerifyLink(peeked?.link ?? null);
  }

  function requireSignupFields() {
    const technicianSignup = isTechnicianIdentity({
      email: email.trim(),
      firstName: firstName.trim(),
      surname: surname.trim(),
      name: `${firstName.trim()} ${surname.trim()}`,
    });
    if (!firstName.trim() || !surname.trim() || !email.trim() || !phone.trim() || (!technicianSignup && !referrerCode.trim())) {
      throw new Error("Please fill all required fields, including the referrer code.");
    }
    if (!isKnownDialCode(phoneCountryCode)) {
      setPhoneCodeError(INVALID_COUNTRY_CODE_MESSAGE);
      throw new Error(INVALID_COUNTRY_CODE_MESSAGE);
    }
    if (completingGoogle && (!homeAddress.trim() || !city.trim() || !state.trim() || !country.trim() || !phoneCountryCode.trim())) {
      throw new Error("Please fill all required fields, including address, city, state, country, and phone number.");
    }
    if (!completingGoogle && password.length < 8) {
      throw new Error("Password must be at least 8 characters.");
    }
    if (completingGoogle && !onboarding?.hasPassword && password.length < 8) {
      throw new Error("Password must be at least 8 characters.");
    }
    return technicianSignup;
  }

  async function continueAfterReferrer(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setReferrerError(null);
    try {
      const technicianSignup = requireSignupFields();
      if (!technicianSignup) {
        try {
          await checkReferrerCode({ data: { code: referrerCode } });
        } catch {
          setReferrerError("Please enter a valid referrer code.");
          requestAnimationFrame(() => referrerRef.current?.focus());
          return;
        }
      }
      setStep(2);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Please check the form and try again.");
    }
  }

  async function createAccountAfterCaptcha(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const token = await getCaptchaToken();
      await verifyRecaptcha({ data: { token } });
      const username = generateUsername(firstName, surname);
      const fullName = `${firstName.trim()} ${surname.trim()}`;
      const normalizedPhone = normalizeSignupPhone(phoneCountryCode, phone);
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
        phoneCountryCode: normalizedPhone.phoneCountryCode,
        phone: normalizedPhone.phone,
        username,
        referrerCode: referrerCode.trim(),
        callbackURL: VERIFY_CALLBACK_PATH,
      } as any);
      if (result.error) throw new Error(result.error.message || "Could not create that account.");
      if (referrerCode.trim()) {
        await saveSignupReferrer({ data: { email: email.trim(), code: referrerCode.trim() } });
      }
      await holdForVerify(email.trim());
      setStep(3);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not open that account.");
      if (window.grecaptcha && widgetId.current != null) window.grecaptcha.reset(widgetId.current);
    } finally {
      setBusy(false);
    }
  }

  async function finishGoogleAfterCaptcha(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const token = await getCaptchaToken();
      await verifyRecaptcha({ data: { token } });
      const next = await finishGoogleOnboarding({
        data: {
          firstName: firstName.trim(),
          surname: surname.trim(),
          homeAddress: homeAddress.trim(),
          city: city.trim(),
          state: state.trim(),
          country: country.trim(),
          phoneCountryCode: phoneCountryCode.trim(),
          phone: sanitizeLocalPhoneInput(phone, phoneCountryCode),
          referrerCode: referrerCode.trim(),
          password,
          captchaToken: token,
        },
      });
      if (next.step === "verify_email") {
        await holdForVerify(next.email);
        setStep(3);
        return;
      }
      onOnboardingFinished?.();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not finish registration.");
      if (window.grecaptcha && widgetId.current != null) window.grecaptcha.reset(widgetId.current);
    } finally {
      setBusy(false);
    }
  }

  async function requestReset(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const resolved = await resolveLoginEmail({ data: { identifier: identifier.trim() } });
      const result = await authClient.requestPasswordReset({
        email: resolved.email,
        redirectTo: "/reset-password",
      });
      if (result.error) throw new Error(result.error.message || "Could not send the reset email.");
      setResetSent(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not send the reset email.");
    } finally {
      setBusy(false);
    }
  }

  async function login(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const token = await getCaptchaToken();
      await verifyRecaptcha({ data: { token } });
      const resolved = await resolveLoginEmail({ data: { identifier: identifier.trim() } });
      const result = await authClient.signIn.email({
        email: resolved.email,
        password,
        callbackURL: AFTER_AUTH_PATH,
      });
      if (result.error) {
        const message = result.error.message || "Those details did not match.";
        if (/verif/i.test(message)) {
          await holdForVerify(resolved.email);
          setStep(3);
          throw new Error("Verify that email before signing in.");
        }
        throw new Error(message);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Sign-in failed.");
      if (window.grecaptcha && widgetId.current != null) window.grecaptcha.reset(widgetId.current);
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    if (!pendingEmail) return;
    setBusy(true);
    setError(null);
    try {
      await resendClientVerification({ data: { email: pendingEmail } });
      await holdForVerify(pendingEmail);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not resend.");
    } finally {
      setBusy(false);
    }
  }

  async function changePendingEmail(event: FormEvent) {
    event.preventDefault();
    if (!pendingEmail) return;
    setBusy(true);
    setError(null);
    try {
      const next = await correctPendingEmail({ data: { currentEmail: pendingEmail, nextEmail: fixEmail } });
      await holdForVerify(next.email);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update that email.");
    } finally {
      setBusy(false);
    }
  }

  async function continueWithGoogle() {
    setBusy(true);
    setError(null);
    try {
      await signIn("google", { callbackURL: "/login", errorCallbackURL: "/login" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Google sign-in failed.");
      setBusy(false);
    }
  }

  const cardClass = `w-full max-h-[calc(100dvh-6rem)] overflow-y-auto rounded-2xl border border-border bg-surface p-4 sm:p-5 ${compact ? "" : "max-w-sm"}`;

  if (pendingEmail || step === 3) {
    return (
      <div className={cardClass}>
        <div className="grid gap-3">
          <h1 className="font-display text-3xl leading-none">Check your email</h1>
          <p className="text-sm">
            An email verification link to complete your sign up has been sent to your email. Visit your email{" "}
            <strong>{pendingEmail}</strong> and click on the link to complete your account opening.
          </p>
          {verifyLink ? (
            <a
              href={verifyLink}
              className="inline-flex h-11 items-center justify-center rounded-xl bg-primary px-4 text-sm font-medium text-primary-fg"
            >
              Open verification link
            </a>
          ) : (
            <p className="text-sm text-muted">Check that inbox for the Tradexa Global link. It expires in 24 hours.</p>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => void resend()}
            className="h-11 rounded-xl border border-border text-sm disabled:opacity-40"
          >
            {busy ? "Sending…" : "Resend link"}
          </button>
          <form onSubmit={(event) => void changePendingEmail(event)} className="grid gap-2">
            <label className="text-xs text-muted">Wrong email? Enter the correct address</label>
            <input
              type="email"
              value={fixEmail}
              onChange={(event) => setFixEmail(event.target.value)}
              className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary"
            />
            <button type="submit" disabled={busy} className="h-11 rounded-xl border border-border text-sm disabled:opacity-40">
              Update email and resend
            </button>
          </form>
          {error && <p className="text-sm text-down">{error}</p>}
        </div>
      </div>
    );
  }

  const countryChoices = COUNTRY_OPTIONS.some((item) => item.country === country)
    ? COUNTRY_OPTIONS
    : [...COUNTRY_OPTIONS, { country, iso2: "", dial: phoneCountryCode, currency: "USD" }];

  const countrySelect = (
    <select
      value={country}
      onChange={(e) => {
        const next = applyCountrySelection(e.target.value);
        setCountry(next.country);
        if (next.dial) {
          setPhoneCountryCode(next.dial);
          setPhoneCodeError(null);
        }
      }}
      className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary"
      required
    >
      {countryChoices.map((item) => (
        <option key={item.iso2 || item.country} value={item.country}>{item.country}</option>
      ))}
    </select>
  );

  const phoneFields = (
    <>
      <label className="text-xs text-muted" htmlFor="phone-country-code">
        Phone country code
      </label>
      <PhoneCountryCodeInput
        id="phone-country-code"
        value={phoneCountryCode}
        invalid={Boolean(phoneCodeError)}
        onChange={(digits) => {
          const next = applyDialInput(digits, country);
          setPhoneCountryCode(next.dial);
          setPhoneCodeError(dialCodeFieldError(next.dial));
          if (next.changedCountry) setCountry(next.country);
        }}
      />
      {phoneCodeError && <p className="text-sm text-down">{phoneCodeError}</p>}
      <label className="text-xs text-muted" htmlFor="phone-number">
        Phone number
      </label>
      <input
        id="phone-number"
        type="tel"
        value={phone}
        onChange={(e) => setPhone(sanitizeLocalPhoneInput(e.target.value, phoneCountryCode))}
        className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary"
        required
      />
    </>
  );

  const passwordField = (
    <>
      <label className="text-xs text-muted">Password</label>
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
    </>
  );

  return (
    <div className={cardClass}>
      {!compact && (
        <div className="mb-4">
          <img src="/logo.png" alt="Tradexa Global" className="h-16 w-auto max-w-full object-contain" />
          <h1 className="mt-3 font-display text-3xl leading-none">
            {completingGoogle ? "Complete your registration" : mode === "up" ? "Open an account" : "Sign in"}
          </h1>
          {completingGoogle ? (
            <p className="mt-2 text-sm text-muted">
              Google filled in your name and email. Add the rest of your details, then verify the referrer code.
            </p>
          ) : null}
        </div>
      )}
      {googleEnabled && !completingGoogle ? (
        <div className="grid gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              void continueWithGoogle();
            }}
            className="h-11 rounded-xl border border-border text-sm hover:bg-surface-2 disabled:opacity-40"
          >
            Continue with Google
          </button>
        </div>
      ) : null}

      {completingGoogle ? (
        step === 1 ? (
          <form onSubmit={(event) => void continueAfterReferrer(event)} className="mt-4 grid gap-2 pb-4">
            <label className="text-xs text-muted">First Name</label>
            <input value={firstName} onChange={(e) => setFirstName(e.target.value)} className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary" required />
            <label className="text-xs text-muted">Surname</label>
            <input value={surname} onChange={(e) => setSurname(e.target.value)} className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary" required />
            <label className="text-xs text-muted">Home Address</label>
            <input value={homeAddress} onChange={(e) => setHomeAddress(e.target.value)} className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary" required />
            <label className="text-xs text-muted">City</label>
            <input value={city} onChange={(e) => setCity(e.target.value)} className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary" required />
            <label className="text-xs text-muted">State/Province</label>
            <input value={state} onChange={(e) => setState(e.target.value)} className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary" required />
            <label className="text-xs text-muted">Country</label>
            {countrySelect}
            {phoneFields}
            <label className="text-xs text-muted">Email</label>
            <input type="email" value={email} readOnly className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none" />
            <label className="text-xs text-muted">Referrer code (required)</label>
            <ReferrerCodeInput
              ref={referrerRef}
              value={referrerCode}
              onChange={(value) => {
                setReferrerCode(value);
                setReferrerError(null);
              }}
              invalid={Boolean(referrerError)}
              className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary"
              placeholder="Enter referrer code"
            />
            {referrerExampleHint(referrerExample) && (
              <p className="text-xs text-muted">{referrerExampleHint(referrerExample)}</p>
            )}
            {referrerError && <p className="text-sm text-down">{referrerError}</p>}
            {!onboarding?.hasPassword ? passwordField : null}
            {error && <p className="text-sm text-down">{error}</p>}
            <button type="submit" disabled={busy} className="mt-1 h-11 rounded-xl bg-primary font-medium text-primary-fg disabled:opacity-40">
              Continue
            </button>
          </form>
        ) : (
          <form onSubmit={(event) => void finishGoogleAfterCaptcha(event)} className="mt-4 grid gap-2 pb-4">
            <p className="text-sm text-muted">Confirm you are human, then we will email a verification link.</p>
            <div ref={captchaRef} className="mt-2" />
            {!SITE_KEY && <p className="text-sm text-muted">Human verification continues in this preview.</p>}
            {error && <p className="text-sm text-down">{error}</p>}
            <button type="submit" disabled={busy} className="mt-1 h-11 rounded-xl bg-primary font-medium text-primary-fg disabled:opacity-40">
              {busy ? "Sending…" : "Verify and send link"}
            </button>
            <button type="button" onClick={() => setStep(1)} className="text-sm text-muted">Back</button>
          </form>
        )
      ) : mode === "up" ? (
        step === 1 ? (
          <form onSubmit={(event) => void continueAfterReferrer(event)} className="mt-4 grid gap-2 pb-4">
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
            {countrySelect}
            {phoneFields}
            <label className="text-xs text-muted">Email</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary" required />
            <label className="text-xs text-muted">Referrer code (required)</label>
            <ReferrerCodeInput
              ref={referrerRef}
              value={referrerCode}
              onChange={(value) => {
                setReferrerCode(value);
                setReferrerError(null);
              }}
              invalid={Boolean(referrerError)}
              className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary"
              placeholder="Enter referrer code"
            />
            {referrerExampleHint(referrerExample) && (
              <p className="text-xs text-muted">{referrerExampleHint(referrerExample)}</p>
            )}
            {referrerError && <p className="text-sm text-down">{referrerError}</p>}
            {passwordField}
            {error && <p className="text-sm text-down">{error}</p>}
            <button type="submit" className="mt-1 h-11 rounded-xl bg-primary font-medium text-primary-fg">Continue</button>
          </form>
        ) : (
          <form onSubmit={(event) => void createAccountAfterCaptcha(event)} className="mt-4 grid gap-2 pb-4">
            <p className="text-sm text-muted">Confirm you are human to open the account for {email}.</p>
            <div ref={captchaRef} className="mt-2" />
            {!SITE_KEY && <p className="text-sm text-muted">Human verification continues in this preview.</p>}
            {error && <p className="text-sm text-down">{error}</p>}
            <button type="submit" disabled={busy} className="mt-1 h-11 rounded-xl bg-primary font-medium text-primary-fg disabled:opacity-40">
              {busy ? "Opening…" : "Open an account"}
            </button>
            <button type="button" onClick={() => setStep(1)} className="text-sm text-muted">Back</button>
          </form>
        )
      ) : forgot ? (
        <form onSubmit={requestReset} className="mt-4 grid gap-2 pb-4">
          <p className="text-sm text-muted">Enter your email, phone, or username and we will send a reset link.</p>
          <label className="text-xs text-muted">Email, phone, or username</label>
          <input value={identifier} onChange={(e) => setIdentifier(e.target.value)} className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary" required />
          {resetSent && <p className="text-sm text-up">If that account exists, a reset link is on its way.</p>}
          {error && <p className="text-sm text-down">{error}</p>}
          <button type="submit" disabled={busy} className="mt-1 h-11 rounded-xl bg-primary font-medium text-primary-fg disabled:opacity-40">
            {busy ? "Sending…" : "Send reset link"}
          </button>
          <button type="button" onClick={() => { setForgot(false); setResetSent(false); setError(null); }} className="text-sm text-muted">
            Back to sign in
          </button>
        </form>
      ) : (
        <form onSubmit={login} className="mt-4 grid gap-2 pb-4">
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
          <div ref={captchaRef} className="mt-2" />
          {error && <p className="text-sm text-down">{error}</p>}
          <button type="submit" disabled={busy} className="mt-1 h-11 rounded-xl bg-primary font-medium text-primary-fg disabled:opacity-40">
            {busy ? "Signing in…" : "Sign in"}
          </button>
          <button type="button" onClick={() => { setForgot(true); setError(null); }} className="text-sm text-muted hover:text-fg">
            Forgot password?
          </button>
        </form>
      )}

      {!pendingEmail && step === 1 && !completingGoogle && (
        <button
          type="button"
          onClick={() => {
            setMode((current) => (current === "in" ? "up" : "in"));
            setError(null);
            setReferrerError(null);
            setStep(1);
          }}
          className="mt-3 text-sm text-muted hover:text-fg"
        >
          {mode === "up" ? "Already have an account? Sign in" : "New here? Open an account"}
        </button>
      )}
    </div>
  );
}

/** Server-side reCAPTCHA check shared by signup, sign-in, and Google onboarding. */
export async function assertRecaptchaToken(tokenInput: string): Promise<{ ok: true; skipped: boolean }> {
  const token = String(tokenInput ?? "").trim();
  if (!token) throw new Error("Missing reCAPTCHA token.");

  const secret = process.env.RECAPTCHA_SECRET_KEY?.trim();
  if (!secret) {
    // Allow through in environments where the key is not yet configured.
    console.warn("[captcha] RECAPTCHA_SECRET_KEY not set — skipping verification");
    return { ok: true, skipped: true };
  }

  const res = await fetch("https://www.google.com/recaptcha/api/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      secret,
      response: token,
    }),
  });

  const json = (await res.json()) as { success?: boolean; "error-codes"?: string[] };
  if (!json.success) {
    throw new Error("reCAPTCHA verification failed. Please try again.");
  }
  return { ok: true, skipped: false };
}

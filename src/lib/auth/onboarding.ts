/**
 * Customer onboarding completeness after Google (or any social) sign-in.
 *
 * Email/password customers already set a password and verify email at signup,
 * so a credential password plus a verified email is enough to treat them as
 * complete. New Google users arrive with neither, and must finish the same
 * profile, password, captcha, and email-verification steps before the desk opens.
 */

export type OnboardingStep = "complete" | "profile" | "verify_email";

export type OnboardingProfile = {
  firstName?: string | null;
  surname?: string | null;
  homeAddress?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  phone?: string | null;
  phoneCountryCode?: string | null;
  pendingReferrerCode?: string | null;
  attachedReferrer?: boolean;
};

export type OnboardingInput = OnboardingProfile & {
  isStaff: boolean;
  isDevFallback?: boolean;
  hasPassword: boolean;
  emailVerified: boolean;
  technicianSignup?: boolean;
};

export type OnboardingStatus = {
  step: OnboardingStep;
  email: string;
  firstName: string;
  surname: string;
  homeAddress: string;
  city: string;
  state: string;
  country: string;
  phone: string;
  phoneCountryCode: string;
  referrerCode: string;
  hasPassword: boolean;
  emailVerified: boolean;
  isStaff: boolean;
};

function filled(value: string | null | undefined): boolean {
  return Boolean((value ?? "").trim());
}

/** True when Google-onboarding profile fields (and referrer, unless technician) are present. */
export function isGoogleProfileComplete(input: OnboardingProfile & { technicianSignup?: boolean }): boolean {
  if (
    !filled(input.firstName) ||
    !filled(input.surname) ||
    !filled(input.homeAddress) ||
    !filled(input.city) ||
    !filled(input.state) ||
    !filled(input.country) ||
    !filled(input.phone) ||
    !filled(input.phoneCountryCode)
  ) {
    return false;
  }
  if (input.technicianSignup) return true;
  return filled(input.pendingReferrerCode) || Boolean(input.attachedReferrer);
}

/**
 * Existing completed customers (password + verified email) and staff skip the
 * Google completion form. Everyone else is held on profile or email verification.
 */
export function resolveOnboardingStep(input: OnboardingInput): OnboardingStep {
  if (input.isDevFallback || input.isStaff) return "complete";
  if (input.hasPassword && input.emailVerified) return "complete";
  if (!input.hasPassword || !isGoogleProfileComplete(input)) return "profile";
  if (!input.emailVerified) return "verify_email";
  return "complete";
}

export function onboardingRedirectMessage(step: OnboardingStep): string {
  if (step === "verify_email") return "Verify your email before opening your account.";
  return "Complete your registration before opening your account.";
}

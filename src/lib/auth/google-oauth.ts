/**
 * Direct Google Cloud OAuth for this app (Better Auth `socialProviders.google`).
 *
 * Enabled only when BOTH `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set,
 * so local/dev/builds without those vars never crash and the Google button stays
 * hidden. The callback path is Better Auth's native
 * `/api/auth/callback/google`.
 */

/** Read an env var, treating empty/whitespace as unset. */
function env(key: string): string | undefined {
  const value = process.env[key]?.trim();
  return value ? value : undefined;
}

export function googleClientId(): string | undefined {
  return env("GOOGLE_CLIENT_ID");
}

export function googleClientSecret(): string | undefined {
  return env("GOOGLE_CLIENT_SECRET");
}

/** True when direct Google OAuth credentials are present. */
export function isGoogleOAuthConfigured(
  clientId: string | undefined = googleClientId(),
  clientSecret: string | undefined = googleClientSecret(),
): boolean {
  return Boolean(clientId?.trim() && clientSecret?.trim());
}

export const GOOGLE_PROVIDER_ID = "google" as const;
export const GOOGLE_CALLBACK_PATH = "/api/auth/callback/google";

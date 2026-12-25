/**
 * Social providers this app offers for sign-in.
 *
 * Google uses Better Auth's native `socialProviders.google` and talks directly
 * to Google Cloud OAuth (`GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`). The
 * callback is `/api/auth/callback/google`.
 *
 * Kept dependency-free so the client can import it without pulling the
 * server-only Better Auth instance (and `pg`) into the browser bundle.
 */
export type SocialProvider = {
  /** Better Auth social provider id; also the callback path segment. */
  providerId: "google";
  /** Human label for the sign-in button. */
  label: string;
};

export const GOOGLE_PROVIDER: SocialProvider = {
  providerId: "google",
  label: "Google",
};

# Tradexa Global

Paper trading desk with live quotes, demo and real books, and signal-based trading. There is one sign-in, a public FX homepage, and the desk at /desk.

## Books

- **Demo** starts with $100,000 of virtual cash.
- **Real** starts empty. Credit it from the desk (simulated funding, not a bank transfer).
- Both books can follow open signals. Staff post and close signals.

## Sign-in

- `/` — public FX homepage.
- `/login` — one sign-in.
- `/dashboard` — customer landing page after a client signs in.
- `/desk` — the trading desk. Staff still land here after sign-in.

### Google Cloud OAuth

Google sign-in talks directly to Google (Better Auth `socialProviders.google`). Set:

- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`

Authorized redirect URI: `<BETTER_AUTH_URL>/api/auth/callback/google`  
Production: `https://tradexaglobalfx.com/api/auth/callback/google`

The **Continue with Google** button appears only when both Google env vars are set.

A new Google user is not opened onto the dashboard yet. Google only prefills first name, surname, and email. The customer then completes address, country, phone, referrer code, password, human verification, and email verification. Existing customers who already finished registration, plus Admin and TwinkleTechnician accounts, still sign straight in.

## Stack

TanStack Start, React, Better Auth, Yahoo Finance quotes, PGLite locally or Postgres via `DATABASE_URL`.

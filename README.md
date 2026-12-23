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

## Stack

TanStack Start, React, Better Auth, Yahoo Finance quotes, PGLite locally or Postgres via `DATABASE_URL`.

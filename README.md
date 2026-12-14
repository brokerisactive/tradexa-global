# Tradexa Global

Paper trading desk with live quotes, a client door and a staff door, demo and real books, and signal-based trading.

## Books

- **Demo** starts with $100,000 of virtual cash.
- **Real** starts empty. Credit it from the desk (simulated funding, not a bank transfer).
- Both books can follow open signals. Staff post and close signals.

## Doors

- `/login/client` — open an account or sign in to your own book.
- `/login/staff` — admin and customer care. The first staff account becomes admin.

## Stack

TanStack Start, React, Better Auth, Yahoo Finance quotes, PGLite locally or Postgres via `DATABASE_URL`.

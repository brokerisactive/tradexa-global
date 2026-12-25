export type WalletAction = "credit" | "debit" | "set";

export type WalletChange = {
  next: number;
  delta: number;
};

function moneyRound(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Apply a credit, debit, or set against a wallet balance. Rejects negatives. */
export function applyWalletAction(current: number, action: WalletAction, amount: number): WalletChange {
  if (!Number.isFinite(current) || current < 0) {
    throw new Error("That wallet balance is unavailable.");
  }
  if (!Number.isFinite(amount)) throw new Error("Enter a valid amount.");
  const rounded = moneyRound(amount);
  const cash = moneyRound(current);

  if (action === "credit") {
    if (rounded <= 0) throw new Error("Enter a credit amount greater than zero.");
    if (rounded > 1_000_000) throw new Error("Credit up to $1,000,000 at a time.");
    return { next: moneyRound(cash + rounded), delta: rounded };
  }

  if (action === "debit") {
    if (rounded <= 0) throw new Error("Enter a debit amount greater than zero.");
    if (rounded - cash > 0.001) throw new Error("The wallet cannot go below zero.");
    return { next: moneyRound(cash - rounded), delta: moneyRound(-rounded) };
  }

  if (action !== "set") throw new Error("Unknown wallet action.");
  if (rounded < 0) throw new Error("The wallet cannot be set below zero.");
  if (rounded > 10_000_000) throw new Error("Set a balance up to $10,000,000.");
  return { next: rounded, delta: moneyRound(rounded - cash) };
}

export function cleanWalletNote(value: unknown): string | null {
  const note = String(value ?? "")
    .trim()
    .replace(/\s+/g, " ");
  if (!note) return null;
  if (note.length > 240) throw new Error("Keep the note under 240 characters.");
  return note;
}

export function cleanWalletAction(value: unknown): WalletAction {
  if (value === "credit" || value === "debit" || value === "set") return value;
  throw new Error("Choose credit, debit, or set.");
}

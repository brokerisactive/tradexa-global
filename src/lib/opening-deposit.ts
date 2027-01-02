/** Opening-deposit rules for client Real MT5 account creation. */

export function currencyFractionDigits(currency: string) {
  const code = (currency || "USD").toUpperCase();
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: code }).resolvedOptions()
      .maximumFractionDigits ?? 2;
  } catch {
    return 2;
  }
}

export function parseOpeningDeposit(value: unknown, currency: string) {
  if (value == null || value === "") return 0;
  if (typeof value === "string" && value.trim() === "") return 0;
  const raw = typeof value === "number" ? String(value) : String(value).trim();
  if (!/^\d+(\.\d+)?$/.test(raw)) {
    throw new Error("Enter a valid opening deposit.");
  }
  const amount = Number(raw);
  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error("Enter a valid opening deposit.");
  }
  const digits = currencyFractionDigits(currency);
  const fraction = raw.includes(".") ? raw.split(".")[1] ?? "" : "";
  if (fraction.length > digits) {
    throw new Error(`Enter an opening deposit with up to ${digits} decimal places.`);
  }
  if (amount > 1_000_000) throw new Error("Enter an amount up to 1,000,000.");
  const factor = 10 ** digits;
  return Math.round(amount * factor) / factor;
}

export function openingDepositExceedsAvailable(amount: number, available: number) {
  return amount > available + 0.0000001;
}

export function insufficientOpeningDepositMessage(currency: string) {
  return `Insufficient balance in your ${currency.toUpperCase()} wallet.`;
}

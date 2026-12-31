import { applyWalletAction, type WalletAction } from "./admin-wallet.ts";
import { walletCurrencies } from "./currency.ts";
import { convertAmount } from "./ledger-ref.ts";
import { fallbackFxRate } from "./fx-fallback.ts";

export function allowedRealCurrencies(localCurrency: string): string[] {
  return walletCurrencies(localCurrency || "USD");
}

export function assertAllowedRealCurrency(currency: string, localCurrency: string): string {
  const code = String(currency || "")
    .trim()
    .toUpperCase();
  const allowed = allowedRealCurrencies(localCurrency);
  if (!allowed.includes(code)) {
    throw new Error(`Choose one of this Customer's wallet currencies: ${allowed.join(", ")}.`);
  }
  return code;
}

export function planRealWalletAction(
  existingAvailable: number | null,
  action: WalletAction,
  amount: number,
) {
  const created = existingAvailable == null;
  const current = existingAvailable ?? 0;
  if (action !== "credit" && created && current === 0 && action === "debit") {
    throw new Error("The wallet cannot go below zero.");
  }
  const change = applyWalletAction(current, action, amount);
  if (change.next < 0) throw new Error("The wallet cannot go below zero.");
  return { created, current, ...change };
}

export function assertMatchingTransferCurrency(walletCurrency: string, accountCurrency: string) {
  if (walletCurrency.toUpperCase() !== accountCurrency.toUpperCase()) {
    throw new Error("Transfer currency must match the MT5 account.");
  }
}

export function previewWalletConversion(from: string, to: string, amount: number, rate = fallbackFxRate(from, to)) {
  if (from.toUpperCase() === to.toUpperCase()) throw new Error("Choose two different currencies.");
  if (!(amount > 0)) throw new Error("Enter an amount greater than zero.");
  return {
    from: from.toUpperCase(),
    to: to.toUpperCase(),
    amount,
    rate,
    destinationAmount: convertAmount(amount, rate),
  };
}

export function applyNonUsdTransfer(available: number, amount: number) {
  if (available + 0.0001 < amount) throw new Error("Not enough available balance.");
  return Math.round((available - amount) * 10000) / 10000;
}

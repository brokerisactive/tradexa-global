import type { WalletKind } from "@/lib/orders.types";

export type WalletBookKind = WalletKind | "standard";

export function walletBookKind(kind: string | null | undefined): WalletBookKind {
  if (kind === "demo") return "demo";
  if (kind === "standard") return "standard";
  return "real";
}

/** Demo signs are blue; Real (and Standard live) signs are green. */
export function walletSignClass(kind: WalletBookKind): string {
  return kind === "demo" ? "text-demo-sign" : "text-real-sign";
}

export function currencyAmountParts(amount: number, currency = "USD"): Intl.NumberFormatPart[] {
  const code = (currency || "USD").toUpperCase();
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).formatToParts(amount);
  } catch {
    const parts: Intl.NumberFormatPart[] = [];
    if (amount < 0) parts.push({ type: "minusSign", value: "-" });
    parts.push({ type: "currency", value: code });
    parts.push({ type: "literal", value: " " });
    parts.push({ type: "integer", value: Math.abs(amount).toFixed(2) });
    return parts;
  }
}

export function formatWalletAmount(amount: number, currency = "USD"): string {
  return currencyAmountParts(amount, currency)
    .map((part) => part.value)
    .join("");
}

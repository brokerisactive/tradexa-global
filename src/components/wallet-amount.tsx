import {
  currencyAmountParts,
  walletSignClass,
  type WalletBookKind,
} from "@/lib/wallet-amount";

export function WalletAmount({
  amount,
  kind,
  currency = "USD",
  signed = false,
  className,
}: {
  amount: number;
  kind: WalletBookKind;
  currency?: string;
  signed?: boolean;
  className?: string;
}) {
  const value = signed ? Math.abs(amount) : amount;
  const parts = currencyAmountParts(value, currency);
  const prefix = signed ? (amount > 0.004 ? "+" : amount < -0.004 ? "−" : "") : "";
  return (
    <span className={`tabular-nums ${className ?? ""}`.trim()}>
      {prefix}
      {parts.map((part, index) =>
        part.type === "currency" ? (
          <span key={`${part.type}-${index}`} className={walletSignClass(kind)}>
            {part.value}
          </span>
        ) : (
          <span key={`${part.type}-${index}`}>{part.value}</span>
        ),
      )}
    </span>
  );
}

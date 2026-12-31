import type { DashboardPosition, DashboardWallet, SignalAudience } from "@/lib/dashboard.types";
import type { WalletKind } from "@/lib/orders.types";

export function markPrice(symbol: string, avgPrice: number, quotes: Record<string, { price: number } | undefined>) {
  const last = quotes[symbol]?.price;
  return last != null && Number.isFinite(last) ? last : avgPrice;
}

export function walletEquity(
  wallet: DashboardWallet,
  positions: DashboardPosition[],
  quotes: Record<string, { price: number } | undefined>,
) {
  return (
    wallet.cash +
    positions
      .filter((holding) => holding.wallet === wallet.kind)
      .reduce((sum, holding) => sum + holding.shares * markPrice(holding.symbol, holding.avgPrice, quotes), 0)
  );
}

export function walletOpenPnl(
  wallet: WalletKind,
  positions: DashboardPosition[],
  quotes: Record<string, { price: number } | undefined>,
) {
  return positions
    .filter((holding) => holding.wallet === wallet)
    .reduce((sum, holding) => {
      const last = quotes[holding.symbol]?.price;
      if (last == null) return sum;
      return sum + holding.shares * (last - holding.avgPrice);
    }, 0);
}

/** Real totals exclude Demo. Demo stays on its own labeled card. */
export function totalBalance(_demo: DashboardWallet, real: DashboardWallet) {
  return real.cash;
}

export function totalEquity(
  _demo: DashboardWallet,
  real: DashboardWallet,
  positions: DashboardPosition[],
  quotes: Record<string, { price: number } | undefined>,
) {
  return walletEquity(real, positions, quotes);
}

export function availableFunds(_demo: DashboardWallet, real: DashboardWallet) {
  return real.freeCash;
}

/** Desk and technician signals are global. Admin signals follow the client's referrer. */
export function signalVisibleToClient(input: SignalAudience) {
  if (!input.authorId) return true;
  if (input.authorRole === "technician" || input.authorRole === "support" || input.authorRole == null) {
    return true;
  }
  if (input.authorRole === "admin") {
    return Boolean(input.referredBy) && input.referredBy === input.authorId;
  }
  return true;
}

export function landingPathForRole(role: string | null | undefined): "/dashboard" | "/desk" {
  return role === "client" ? "/dashboard" : "/desk";
}

export function verificationLabel(emailVerified: boolean, accountStatus: string, verificationStatus?: string) {
  if (accountStatus === "restricted") return "Restricted";
  if (verificationStatus === "approved") return "Approved";
  if (verificationStatus === "rejected") return "Rejected";
  if (verificationStatus === "pending") return "Pending verification";
  if (emailVerified) return "Verified";
  return "Pending verification";
}

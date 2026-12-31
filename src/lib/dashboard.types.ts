import type { ClientStatus, Role, Signal, WalletKind } from "@/lib/orders.types";

export type CashMovementKind = "deposit" | "withdrawal";
export type CashMovementStatus = "completed" | "pending" | "failed";

export type DashboardWallet = {
  kind: WalletKind;
  cash: number;
  freeCash: number;
};

export type DashboardPosition = {
  wallet: WalletKind;
  symbol: string;
  name: string;
  shares: number;
  avgPrice: number;
};

export type CashMovement = {
  id: string;
  kind: CashMovementKind;
  amount: number;
  status: CashMovementStatus;
  wallet: WalletKind;
  createdAt: string;
};

export type CustomerProfile = {
  firstName: string | null;
  surname: string | null;
  phone: string | null;
  country: string | null;
  username: string | null;
};

export type CustomerDashboard = {
  userId: string;
  name: string;
  email: string;
  role: Role;
  clientId: string;
  accountCode: string;
  accountName: string;
  accountStatus: ClientStatus;
  verificationStatus: "pending" | "approved" | "rejected";
  registeredAt: string;
  emailVerified: boolean;
  referredBy: string | null;
  profile: CustomerProfile;
  demo: DashboardWallet;
  real: DashboardWallet;
  positions: DashboardPosition[];
  demoTrades: Array<{
    id: string;
    symbol: string;
    side: string;
    qty: number;
    price: number;
    createdAt: string;
  }>;
  movements: CashMovement[];
  signals: Signal[];
};

export type SignalAudience = {
  authorId: string | null;
  authorRole: Role | null;
  referredBy: string | null;
};

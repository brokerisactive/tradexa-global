export type Side = "buy" | "sell";
export type OrderType = "market" | "limit";
export type OrderStatus = "working" | "filled" | "cancelled" | "rejected";
export type Role = "technician" | "admin" | "support" | "client";
export type ClientStatus = "active" | "restricted";
export type WalletKind = "demo" | "real";
export type Conviction = "watch" | "act";
export type RuleDirection = "increase" | "decrease";

export type ClientAccount = {
  id: string;
  code: string;
  name: string;
  status: ClientStatus;
  cash: number;
  userId: string | null;
  email: string | null;
  createdAt: string;
  referrerCodeId?: string | null;
};

export type ClientOrder = {
  id: string;
  clientId: string;
  clientCode: string;
  clientName: string;
  symbol: string;
  name: string;
  side: Side;
  orderType: OrderType;
  qty: number;
  limitPrice: number | null;
  filledQty: number;
  avgFill: number | null;
  status: OrderStatus;
  reason: string | null;
  createdAt: string;
  wallet: WalletKind;
  signalId?: string | null;
  ruleBaseAmount?: number | null;
};

export type BookFill = {
  id: string;
  orderId: string;
  clientId: string;
  symbol: string;
  side: Side;
  qty: number;
  price: number;
  createdAt: string;
};

export type BookPosition = {
  symbol: string;
  name: string;
  shares: number;
  avgPrice: number;
};

export type Viewer = {
  userId: string;
  name: string;
  email: string;
  role: Role;
  clientId: string | null;
  mustChangePassword?: boolean;
};

export type ClientNote = {
  id: string;
  clientId: string;
  authorId: string;
  authorName: string;
  body: string;
  createdAt: string;
};

export type Person = {
  userId: string;
  name: string;
  email: string;
  role: Role;
  emailVerified: boolean;
};

export type Signal = {
  id: string;
  symbol: string;
  name: string;
  side: Side;
  conviction: Conviction;
  note: string | null;
  authorName: string;
  status: "open" | "closed";
  createdAt: string;
  ruleDirection?: RuleDirection | null;
  rulePercent?: number | null;
  ruleIntervalMinutes?: number | null;
};

export type ReferrerCode = {
  id: string;
  adminUserId: string;
  code: string;
  walletAddress: string | null;
  walletType: string | null;
  createdAt: string;
};

export type NonSignalRule = {
  direction: RuleDirection;
  percent: number;
  intervalMinutes: number;
};

export type Book = {
  selectedId: string;
  wallet: WalletKind;
  clients: ClientAccount[];
  cash: number;
  freeCash: number;
  demoCash: number;
  realCash: number;
  positions: BookPosition[];
  orders: ClientOrder[];
  fills: BookFill[];
  signals: Signal[];
  viewer: Viewer;
};

export type PlaceResult = {
  ok: boolean;
  reason: string | null;
  message: string | null;
  book: Book;
};

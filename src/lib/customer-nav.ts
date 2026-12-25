export const CUSTOMER_NAV = [
  { to: "/dashboard", label: "Dashboard", icon: "dashboard" },
  { to: "/dashboard/settings", label: "My Profile", icon: "profile" },
  { to: "/dashboard/wallet", label: "My Wallet", icon: "wallet" },
  { to: "/dashboard/accounts", label: "Trading Accounts", icon: "accounts" },
  { to: "/dashboard/deposit", label: "Deposit Funds", icon: "deposit" },
  { to: "/dashboard/withdraw", label: "Withdraw Funds", icon: "withdraw" },
  { to: "/dashboard/signals", label: "Forex Signals", icon: "signals" },
  { to: "/dashboard/transactions", label: "Transactions", icon: "transactions" },
  { to: "/dashboard/support", label: "Support", icon: "support" },
] as const;

export type CustomerNavIcon = (typeof CUSTOMER_NAV)[number]["icon"];
export type CustomerNavTo = (typeof CUSTOMER_NAV)[number]["to"];

export function navItemActive(pathname: string, to: CustomerNavTo) {
  if (to === "/dashboard") return pathname === "/dashboard" || pathname === "/dashboard/";
  if (to === "/dashboard/accounts") return pathname === "/dashboard/accounts" || pathname.startsWith("/desk");
  return pathname === to || pathname.startsWith(`${to}/`);
}

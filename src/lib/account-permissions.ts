export type VerificationStatus = "pending" | "approved" | "rejected";
export type AccountStatus = "active" | "restricted" | "suspended" | "closed";

export function asVerification(value: string | null | undefined): VerificationStatus {
  if (value === "approved" || value === "rejected") return value;
  return "pending";
}

export function asAccountStatus(value: string | null | undefined): AccountStatus {
  if (value === "restricted" || value === "suspended" || value === "closed") return value;
  return "active";
}

export function verificationLabel(status: VerificationStatus) {
  if (status === "approved") return "Approved";
  if (status === "rejected") return "Rejected";
  return "Pending verification";
}

export function accountStatusLabel(status: AccountStatus) {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

export function canBrowse(_verification: VerificationStatus, _account: AccountStatus) {
  return true;
}

export function canDeposit(account: AccountStatus) {
  return account === "active" || account === "restricted";
}

export function canWithdraw(verification: VerificationStatus, account: AccountStatus) {
  return verification === "approved" && account === "active";
}

export function canOpenTrade(account: AccountStatus) {
  return account === "active";
}

export function canCloseTrade(account: AccountStatus) {
  return account === "active" || account === "restricted";
}

export function canTransfer(account: AccountStatus) {
  return account === "active";
}

export function isReadOnly(account: AccountStatus) {
  return account === "closed";
}

export function assertFinancialAction(
  action: "deposit" | "withdraw" | "transfer" | "trade" | "close",
  verification: VerificationStatus,
  account: AccountStatus,
) {
  if (account === "closed") throw new Error("This account is closed and read-only.");
  if (account === "suspended") throw new Error("This account is suspended.");
  if (action === "withdraw" && !canWithdraw(verification, account)) {
    throw new Error("Withdrawals unlock after identity verification is Approved.");
  }
  if (action === "deposit" && !canDeposit(account)) throw new Error("Deposits are not available on this account.");
  if (action === "transfer" && !canTransfer(account)) throw new Error("Transfers are not available on this account.");
  if (action === "trade" && !canOpenTrade(account)) throw new Error("New trades are blocked on this account.");
  if (action === "close" && !canCloseTrade(account)) throw new Error("Trading is blocked on this account.");
}

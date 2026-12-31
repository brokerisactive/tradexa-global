import type { Role, Viewer } from "./orders.types.ts";

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const PASSWORD_ACTION_LIMIT = 8;
export const PASSWORD_ACTION_WINDOW_MS = 15 * 60 * 1000;

export type PasswordLoginMethods = {
  hasPassword: boolean;
  hasGoogle: boolean;
};

export type PasswordAuditEntry = {
  id: string;
  actorName: string;
  action: string;
  createdAt: string;
};

export type CustomerPasswordStatus = {
  clientId: string;
  email: string;
  hasPassword: boolean;
  hasGoogle: boolean;
  lastChangedByStaffAt: string | null;
  mustChangePassword: boolean;
  history: PasswordAuditEntry[];
};

export class ForbiddenPasswordError extends Error {
  readonly status = 403;
  constructor(message = "Only TwinkleTechnician can manage customer passwords.") {
    super(message);
    this.name = "ForbiddenPasswordError";
  }
}

export class MustChangePasswordError extends Error {
  readonly status = 403;
  constructor() {
    super("Choose a new password before using the portal.");
    this.name = "MustChangePasswordError";
  }
}

/** Only the technician role may manage customer passwords. Admins and customers are rejected. */
export function assertTechnicianPasswordAccess(viewer: Pick<Viewer, "role">): void {
  if (viewer.role !== "technician") {
    throw new ForbiddenPasswordError();
  }
}

export function passwordStrengthError(password: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) return "Password must be at least 8 characters.";
  if (password.length > PASSWORD_MAX_LENGTH) return "Password must be at most 128 characters.";
  return null;
}

export function assertPasswordStrength(password: string): void {
  const error = passwordStrengthError(password);
  if (error) throw new Error(error);
}

export function assertPasswordConfirmation(password: string, confirm: string): void {
  if (password !== confirm) throw new Error("Passwords do not match.");
}

export function loginMethodsLabel(methods: PasswordLoginMethods): string {
  if (methods.hasPassword && methods.hasGoogle) return "Password and Google";
  if (methods.hasPassword) return "Password login";
  if (methods.hasGoogle) return "Google login";
  return "No password login yet";
}

export function passwordActionLabel(action: string): string {
  if (action === "set_password") return "Set a new password";
  if (action === "send_reset_email") return "Sent a password reset email";
  if (action === "customer_changed_password") return "Customer chose a new password";
  return action;
}

export function generateStrongPassword(length = 16): string {
  const size = Math.max(12, Math.min(32, length));
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const symbols = "!@#$%^&*";
  const all = upper + lower + digits + symbols;
  const bytes = new Uint8Array(size);
  crypto.getRandomValues(bytes);
  const chars = [
    upper[bytes[0]! % upper.length]!,
    lower[bytes[1]! % lower.length]!,
    digits[bytes[2]! % digits.length]!,
    symbols[bytes[3]! % symbols.length]!,
  ];
  for (let i = 4; i < size; i += 1) {
    chars.push(all[bytes[i]! % all.length]!);
  }
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = bytes[i]! % (i + 1);
    const current = chars[i]!;
    chars[i] = chars[j]!;
    chars[j] = current;
  }
  return chars.join("");
}

export function isStaffRole(role: Role | string | null | undefined): boolean {
  return role === "technician" || role === "admin" || role === "support";
}

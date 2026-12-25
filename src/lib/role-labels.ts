import type { Role } from "@/lib/orders.types";

/** User-facing role names for the three live roles. Legacy `support` stays readable. */
export function roleLabel(role: Role | string | null | undefined): string {
  if (role === "technician") return "TwinkleTechnician";
  if (role === "admin") return "Admin";
  if (role === "support") return "Support";
  return "Customer";
}

export function isDeskManagerRole(role: Role | string | null | undefined): boolean {
  return role === "admin" || role === "technician";
}

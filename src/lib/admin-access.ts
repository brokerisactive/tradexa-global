import type { Viewer } from "@/lib/orders.types";

export function assertAdminAccount(viewer: Viewer) {
  if (viewer.role !== "admin") throw new Error("Admin only.");
}

export function assertDeskManager(viewer: Viewer) {
  if (viewer.role !== "admin" && viewer.role !== "technician") {
    throw new Error("Admin or TwinkleTechnician only.");
  }
}

/** Where AdminGate should send a signed-in viewer who is not staff. */
export function adminGateRedirect(role: string | null | undefined): "/dashboard" | "/login" | null {
  if (role === "admin" || role === "technician") return null;
  if (role === "client") return "/dashboard";
  return "/login";
}

export function asFinanceList<T>(value: T[] | null | undefined): T[] {
  return Array.isArray(value) ? value : [];
}

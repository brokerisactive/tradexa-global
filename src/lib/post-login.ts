import { landingPathForRole } from "@/lib/dashboard-math";
import type { Role } from "@/lib/orders.types";

export const AFTER_AUTH_PATH = "/dashboard";

export function landingPath(role: Role | string | null | undefined) {
  return landingPathForRole(role);
}

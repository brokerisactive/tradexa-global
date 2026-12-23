import type { Viewer } from "@/lib/orders.types";

export function assertAdminAccount(viewer: Viewer) {
  if (viewer.role !== "admin") throw new Error("Admin only.");
}

export function assertDeskManager(viewer: Viewer) {
  if (viewer.role !== "admin" && viewer.role !== "technician") {
    throw new Error("Admin or TwinkleTechnician only.");
  }
}

import { createServerFn } from "@tanstack/react-start";
import { resolveAccess } from "@/lib/access.server";
import { authMiddleware } from "@/lib/auth/middleware";
import { loadCustomerDashboard } from "@/lib/dashboard.server";

export const getCustomerDashboard = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const viewer = await resolveAccess(context.userId);
    return loadCustomerDashboard(viewer);
  });

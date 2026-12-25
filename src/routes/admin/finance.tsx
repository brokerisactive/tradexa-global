import { createFileRoute } from "@tanstack/react-router";
import { AdminFinancePage } from "@/components/admin-finance";

export const Route = createFileRoute("/admin/finance")({
  component: AdminFinancePage,
});

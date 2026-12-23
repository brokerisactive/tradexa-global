import { createFileRoute } from "@tanstack/react-router";
import { AdminOverviewPage } from "@/components/admin-pages";

export const Route = createFileRoute("/admin/")({
  component: AdminOverviewPage,
});

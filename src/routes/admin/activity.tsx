import { createFileRoute } from "@tanstack/react-router";
import { AdminActivityPage } from "@/components/admin-pages";

export const Route = createFileRoute("/admin/activity")({
  component: AdminActivityPage,
});

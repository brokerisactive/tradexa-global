import { createFileRoute } from "@tanstack/react-router";
import { AdminSignalsPage } from "@/components/admin-pages";

export const Route = createFileRoute("/admin/signals")({
  component: AdminSignalsPage,
});

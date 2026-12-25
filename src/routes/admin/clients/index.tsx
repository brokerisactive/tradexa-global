import { createFileRoute } from "@tanstack/react-router";
import { AdminClientsPage } from "@/components/admin-pages";

export const Route = createFileRoute("/admin/clients/")({
  component: AdminClientsPage,
});

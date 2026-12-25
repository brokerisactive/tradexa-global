import { createFileRoute } from "@tanstack/react-router";
import { AdminClientsPage } from "@/components/admin-pages";

export const Route = createFileRoute("/admin/clients/")({
  validateSearch: (search: Record<string, unknown>): { admin?: string } => ({
    admin: typeof search.admin === "string" && search.admin.trim() ? search.admin.trim() : undefined,
  }),
  component: AdminClientsRoute,
});

function AdminClientsRoute() {
  const { admin } = Route.useSearch();
  return <AdminClientsPage adminFilter={admin} />;
}

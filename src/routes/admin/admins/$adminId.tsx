import { createFileRoute } from "@tanstack/react-router";
import { ManageAdminDetailPage } from "@/components/admin-manage-admins";

export const Route = createFileRoute("/admin/admins/$adminId")({
  component: AdminDetailRoute,
});

function AdminDetailRoute() {
  const { adminId } = Route.useParams();
  return <ManageAdminDetailPage adminId={adminId} />;
}

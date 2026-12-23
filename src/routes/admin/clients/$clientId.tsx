import { createFileRoute } from "@tanstack/react-router";
import { AdminClientDetailPage } from "@/components/admin-pages";

export const Route = createFileRoute("/admin/clients/$clientId")({
  component: ClientDetailRoute,
});

function ClientDetailRoute() {
  const { clientId } = Route.useParams();
  return <AdminClientDetailPage clientId={clientId} />;
}

import { Outlet, createFileRoute } from "@tanstack/react-router";
import { AdminGate } from "@/components/admin-shell";

export const Route = createFileRoute("/admin")({
  component: AdminLayout,
});

function AdminLayout() {
  return (
    <AdminGate>
      <Outlet />
    </AdminGate>
  );
}

import { createFileRoute, Outlet } from "@tanstack/react-router";
import { CustomerGate } from "@/components/customer-gate";

export const Route = createFileRoute("/dashboard")({
  component: DashboardLayout,
});

function DashboardLayout() {
  return <CustomerGate>{() => <Outlet />}</CustomerGate>;
}

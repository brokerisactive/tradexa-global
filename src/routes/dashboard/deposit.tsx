import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/dashboard/deposit")({
  component: DepositLayout,
});

function DepositLayout() {
  return <Outlet />;
}

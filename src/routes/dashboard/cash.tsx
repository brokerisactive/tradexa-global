import { createFileRoute, Navigate } from "@tanstack/react-router";

export const Route = createFileRoute("/dashboard/cash")({
  component: CashRedirect,
});

function CashRedirect() {
  return <Navigate to="/dashboard/transactions" />;
}

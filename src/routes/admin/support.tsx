import { createFileRoute } from "@tanstack/react-router";
import { StaffSupportInbox } from "@/components/staff-support";

export const Route = createFileRoute("/admin/support")({
  component: AdminSupportRoute,
});

function AdminSupportRoute() {
  const ticket = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("ticket") : null;
  return <StaffSupportInbox initialTicketId={ticket} />;
}

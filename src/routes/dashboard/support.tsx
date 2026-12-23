import { createFileRoute } from "@tanstack/react-router";
import { CustomerSupport } from "@/components/customer-support";

export const Route = createFileRoute("/dashboard/support")({
  component: CustomerSupport,
});

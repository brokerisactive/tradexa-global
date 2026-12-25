import { createFileRoute } from "@tanstack/react-router";
import { CustomerSignals } from "@/components/customer-signals";

export const Route = createFileRoute("/dashboard/signals")({
  component: CustomerSignals,
});

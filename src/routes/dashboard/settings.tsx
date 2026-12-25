import { createFileRoute } from "@tanstack/react-router";
import { CustomerSettings } from "@/components/customer-settings";

export const Route = createFileRoute("/dashboard/settings")({
  component: CustomerSettings,
});

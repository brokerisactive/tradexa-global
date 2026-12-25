import { createFileRoute } from "@tanstack/react-router";
import { CustomerAccounts } from "@/components/customer-accounts";

export const Route = createFileRoute("/dashboard/accounts")({
  component: CustomerAccounts,
});

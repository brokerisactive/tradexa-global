import { createFileRoute } from "@tanstack/react-router";
import { CustomerTransactions } from "@/components/customer-transactions";

export const Route = createFileRoute("/dashboard/transactions")({
  component: CustomerTransactions,
});

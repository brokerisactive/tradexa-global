import { createFileRoute } from "@tanstack/react-router";
import { CustomerDeposit } from "@/components/customer-deposit";

export const Route = createFileRoute("/dashboard/deposit/")({
  component: CustomerDeposit,
});

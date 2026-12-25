import { createFileRoute } from "@tanstack/react-router";
import { CustomerWithdraw } from "@/components/customer-withdraw";

export const Route = createFileRoute("/dashboard/withdraw")({
  component: CustomerWithdraw,
});

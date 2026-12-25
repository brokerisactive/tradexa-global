import { createFileRoute } from "@tanstack/react-router";
import { CustomerWallet } from "@/components/customer-wallet";

export const Route = createFileRoute("/dashboard/wallet")({
  component: CustomerWallet,
});

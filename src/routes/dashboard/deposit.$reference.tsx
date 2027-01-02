import { createFileRoute } from "@tanstack/react-router";
import { CustomerDepositDetails } from "@/components/customer-deposit-details";

export const Route = createFileRoute("/dashboard/deposit/$reference")({
  component: DepositDetailsRoute,
});

function DepositDetailsRoute() {
  const { reference } = Route.useParams();
  return <CustomerDepositDetails reference={reference} />;
}

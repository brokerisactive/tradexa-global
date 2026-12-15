import { createFileRoute, Navigate } from "@tanstack/react-router";
import { Desk } from "@/components/desk";
import { useCurrentUserState } from "@/lib/auth/use-current-user";

export const Route = createFileRoute("/desk")({
  component: DeskRoute,
});

function DeskRoute() {
  const { user, isPending } = useCurrentUserState();
  if (isPending) {
    return (
      <main className="grid min-h-screen place-items-center bg-bg px-4 text-fg">
        <p className="text-sm text-muted">Checking your session…</p>
      </main>
    );
  }
  if (!user) return <Navigate to="/login" />;
  return <Desk />;
}

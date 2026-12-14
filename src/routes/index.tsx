import { createFileRoute } from "@tanstack/react-router";
import { Desk } from "@/components/desk";
import { DoorChooser } from "@/components/login-card";
import { useCurrentUserState } from "@/lib/auth/use-current-user";

export const Route = createFileRoute("/")({
  component: Home,
});

function Home() {
  const { user, isPending } = useCurrentUserState();
  if (isPending) {
    return (
      <main className="grid min-h-screen place-items-center bg-bg px-4 text-fg">
        <p className="text-sm text-muted">Checking your session…</p>
      </main>
    );
  }
  if (!user) {
    return (
      <main className="grid min-h-screen place-items-center bg-bg px-4 py-10">
        <DoorChooser />
      </main>
    );
  }
  return <Desk />;
}

import { createFileRoute, Navigate } from "@tanstack/react-router";
import { LoginCard } from "@/components/login-card";
import { useCurrentUserState } from "@/lib/auth/use-current-user";

export const Route = createFileRoute("/login/client")({
  component: ClientLogin,
});

function ClientLogin() {
  const { user, isPending } = useCurrentUserState();
  if (isPending) {
    return (
      <main className="grid min-h-screen place-items-center bg-bg px-4 text-fg">
        <p className="text-sm text-muted">Checking your session…</p>
      </main>
    );
  }
  if (user) return <Navigate to="/" />;
  return (
    <main className="grid min-h-screen place-items-center bg-bg px-4 py-10">
      <LoginCard door="client" />
    </main>
  );
}

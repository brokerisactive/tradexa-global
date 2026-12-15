import { createFileRoute, Navigate } from "@tanstack/react-router";
import { LoginCard } from "@/components/login-card";
import { useCurrentUserState } from "@/lib/auth/use-current-user";

export const Route = createFileRoute("/login")({
  component: LoginPage,
});

function LoginPage() {
  const { user, isPending } = useCurrentUserState();
  if (isPending) {
    return (
      <main className="grid min-h-screen place-items-center bg-black px-4 text-fg">
        <p className="text-sm text-muted">Checking your session…</p>
      </main>
    );
  }
  if (user) return <Navigate to="/desk" />;
  return (
    <main className="grid min-h-screen place-items-center bg-black px-4 py-10">
      <LoginCard />
    </main>
  );
}

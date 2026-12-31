import { useEffect, useState } from "react";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { CustomerShell } from "@/components/customer-shell";
import { MustChangePassword } from "@/components/must-change-password";
import { Desk } from "@/components/desk";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { getViewer } from "@/lib/orders.functions";
import type { Viewer, WalletKind } from "@/lib/orders.types";

export const Route = createFileRoute("/desk")({
  validateSearch: (search: Record<string, unknown>): { wallet?: WalletKind } => ({
    wallet: search.wallet === "real" ? "real" : search.wallet === "demo" ? "demo" : undefined,
  }),
  component: DeskRoute,
});

function DeskRoute() {
  const { user, isPending } = useCurrentUserState();
  const wallet = Route.useSearch().wallet ?? "demo";
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (isPending || !user) {
      setReady(!isPending);
      return;
    }
    let live = true;
    setReady(false);
    void getViewer()
      .then((next) => {
        if (live) setViewer(next);
      })
      .catch(() => {
        if (live) setViewer(null);
      })
      .finally(() => {
        if (live) setReady(true);
      });
    return () => {
      live = false;
    };
  }, [isPending, user]);

  if (isPending) {
    return (
      <main className="grid min-h-screen place-items-center bg-bg px-4 text-fg">
        <p className="text-sm text-muted">Checking your session…</p>
      </main>
    );
  }
  if (!user) return <Navigate to="/login" />;
  if (!ready) {
    return (
      <main className="grid min-h-screen place-items-center bg-bg px-4 text-fg">
        <p className="text-sm text-muted">Opening the desk…</p>
      </main>
    );
  }
  if (!viewer) return <Navigate to="/login" />;
  if (viewer.role === "client") {
    if (viewer.mustChangePassword) {
      return (
        <MustChangePassword
          onDone={() => {
            setReady(false);
            void getViewer()
              .then(setViewer)
              .catch(() => setViewer(null))
              .finally(() => setReady(true));
          }}
        />
      );
    }
    return (
      <CustomerShell name={viewer.name}>
        <Desk initialWallet={wallet} clientChrome />
      </CustomerShell>
    );
  }
  return <Desk initialWallet={wallet} />;
}

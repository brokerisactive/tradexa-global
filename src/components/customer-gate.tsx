import { useEffect, useState, type ReactNode } from "react";
import { Navigate } from "@tanstack/react-router";
import { CustomerShell } from "@/components/customer-shell";
import { MustChangePassword } from "@/components/must-change-password";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { getViewer } from "@/lib/orders.functions";
import type { Viewer } from "@/lib/orders.types";

export function CustomerGate({ children }: { children: (viewer: Viewer) => ReactNode }) {
  const { user, isPending } = useCurrentUserState();
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (isPending || !user) return;
    let live = true;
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

  if (isPending || (user && !ready)) {
    return (
      <main className="grid min-h-screen place-items-center bg-black px-4 text-white">
        <p className="text-sm text-white/60">Checking your session…</p>
      </main>
    );
  }
  if (!user) return <Navigate to="/login" />;
  if (!viewer) return <Navigate to="/login" />;
  if (viewer.role !== "client") return <Navigate to="/desk" />;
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

  return <CustomerShell name={viewer.name}>{children(viewer)}</CustomerShell>;
}

import { useEffect, useState } from "react";
import { Navigate } from "@tanstack/react-router";
import { getViewer } from "@/lib/orders.functions";
import { landingPath } from "@/lib/post-login";

export function SignedInLanding() {
  const [to, setTo] = useState<"/dashboard" | "/desk" | "/login" | null>(null);

  useEffect(() => {
    let live = true;
    void getViewer()
      .then((viewer) => {
        if (live) setTo(landingPath(viewer.role));
      })
      .catch(() => {
        if (live) setTo("/login");
      });
    return () => {
      live = false;
    };
  }, []);

  if (!to) {
    return (
      <main className="grid min-h-screen place-items-center bg-black px-4 text-white">
        <p className="text-sm text-white/60">Opening your account…</p>
      </main>
    );
  }
  return <Navigate to={to} />;
}

import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { LoginCard } from "@/components/login-card";
import { SignedInLanding } from "@/components/signed-in-landing";
import { getOnboardingStatus } from "@/lib/auth/onboarding.functions";
import type { OnboardingStatus } from "@/lib/auth/onboarding";
import { useCurrentUserState } from "@/lib/auth/use-current-user";

export const Route = createFileRoute("/login")({
  component: LoginPage,
  head: () => ({
    meta: [{ title: "Sign in · Tradexa Global" }],
  }),
});

function LoginPage() {
  const { user, isPending } = useCurrentUserState();
  const [onboarding, setOnboarding] = useState<OnboardingStatus | null>(null);
  const [onboardingReady, setOnboardingReady] = useState(false);

  useEffect(() => {
    if (isPending || !user) {
      setOnboarding(null);
      setOnboardingReady(!isPending);
      return;
    }
    let live = true;
    setOnboardingReady(false);
    void getOnboardingStatus()
      .then((status) => {
        if (live) setOnboarding(status);
      })
      .catch(() => {
        if (live) setOnboarding(null);
      })
      .finally(() => {
        if (live) setOnboardingReady(true);
      });
    return () => {
      live = false;
    };
  }, [isPending, user]);

  if (isPending || (user && !onboardingReady)) {
    return (
      <main className="grid min-h-screen place-items-center bg-black px-4 text-fg">
        <p className="text-sm text-muted">Checking your session…</p>
      </main>
    );
  }
  if (user && onboarding?.step === "complete") return <SignedInLanding />;
  if (user && onboarding && onboarding.step !== "complete") {
    return (
      <main className="grid min-h-screen place-items-center bg-black px-4 py-10">
        <LoginCard
          onboarding={onboarding}
          onOnboardingFinished={() => {
            void getOnboardingStatus()
              .then(setOnboarding)
              .catch(() => setOnboarding(null));
          }}
        />
      </main>
    );
  }
  if (user) return <SignedInLanding />;
  return (
    <main className="grid min-h-screen place-items-center bg-black px-4 py-10">
      <LoginCard />
    </main>
  );
}

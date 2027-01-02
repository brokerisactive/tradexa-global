import { useEffect, useState, type ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { CustomerNavIcon } from "@/components/customer-nav-icon";
import { CustomerSupportWidget } from "@/components/customer-support-widget";
import { signOut } from "@/lib/auth/client";
import { CUSTOMER_NAV, navItemActive } from "@/lib/customer-nav";

function Brand() {
  return (
    <Link to="/dashboard" className="flex min-w-0 items-center gap-3">
      <img src="/logo.png" alt="" className="h-9 w-9 rounded-lg object-cover sm:h-10 sm:w-10" />
      <span className="truncate text-sm font-semibold tracking-[0.18em] uppercase sm:text-base">
        Tradexa Global
      </span>
    </Link>
  );
}

function MenuButton({
  open,
  onClick,
}: {
  open: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={open ? "Close menu" : "Open menu"}
      aria-expanded={open}
      onClick={onClick}
      className="grid h-11 w-11 place-items-center rounded-xl text-white"
    >
      <span className="flex w-5 flex-col gap-[5px]" aria-hidden="true">
        <span className="block h-[2px] w-full rounded-full bg-white" />
        <span className="block h-[2px] w-full rounded-full bg-white" />
      </span>
    </button>
  );
}

function SignOutButton({
  signingOut,
  onSignOut,
  className,
}: {
  signingOut: boolean;
  onSignOut: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      disabled={signingOut}
      onClick={onSignOut}
      className={className}
    >
      {signingOut ? "Signing out…" : "Sign out"}
    </button>
  );
}

export function CustomerShell({
  children,
  name,
}: {
  children: ReactNode;
  name?: string | null;
}) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [railOpen, setRailOpen] = useState(true);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setMobileOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [mobileOpen]);

  function signOutNow() {
    setSigningOut(true);
    void signOut().catch(() => setSigningOut(false));
  }

  return (
    <div className="min-h-screen bg-black text-white">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-black/95 backdrop-blur">
        <div className="flex w-full items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <Brand />
          <div className="md:hidden">
            <MenuButton open={mobileOpen} onClick={() => setMobileOpen((value) => !value)} />
          </div>
          <div className="hidden md:block">
            <MenuButton open={railOpen} onClick={() => setRailOpen((value) => !value)} />
          </div>
        </div>
      </header>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex h-dvh flex-col overflow-y-auto bg-black md:hidden" role="dialog" aria-modal="true" aria-label="Client menu">
          <div className="flex items-center justify-between gap-3 px-4 py-4">
            <Brand />
            <MenuButton open onClick={() => setMobileOpen(false)} />
          </div>
          <div className="px-4 pb-8">
            <section className="rounded-[1.6rem] bg-[#1c1c1c] px-5 py-5">
              <p className="text-xs tracking-[0.22em] text-white/55 uppercase">Client Dashboard</p>
              <h2 className="mt-2 text-[1.85rem] leading-[1.05] font-semibold tracking-tight">
                Welcome to your account
              </h2>
              <p className="mt-2 text-sm text-white/60">
                Manage your trading accounts and financial activity.
              </p>
            </section>
            <nav className="mt-3 grid grid-cols-2 gap-3">
              {CUSTOMER_NAV.map((item) => {
                const active = navItemActive(pathname, item.to);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`flex min-h-[5.6rem] flex-col justify-between rounded-[1.15rem] border px-4 py-3 ${
                      active ? "border-white/35 bg-[#141414]" : "border-white/12 bg-black"
                    }`}
                  >
                    <CustomerNavIcon name={item.icon} className="h-6 w-6 text-white/80" />
                    <span className="text-[1.15rem] leading-tight font-semibold">{item.label}</span>
                  </Link>
                );
              })}
            </nav>
            <SignOutButton
              signingOut={signingOut}
              onSignOut={signOutNow}
              className="mt-5 h-12 w-full rounded-xl border border-white/15 text-sm text-white/80 disabled:opacity-50"
            />
          </div>
        </div>
      )}

      <div className="md:flex">
        <aside
          className={`sticky top-[4.6rem] hidden h-[calc(100dvh-4.6rem)] shrink-0 flex-col border-r border-white/10 bg-[#0b0b0b] px-3 py-4 md:flex ${
            railOpen ? "w-64" : "w-[4.75rem]"
          }`}
        >
          {railOpen && (
            <p className="mb-3 px-2 text-[11px] tracking-[0.18em] text-white/45 uppercase">
              {name || "Client"}
            </p>
          )}
          <nav className="grid gap-1">
            {CUSTOMER_NAV.map((item) => {
              const active = navItemActive(pathname, item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  title={item.label}
                  className={`flex h-12 items-center gap-3 rounded-xl px-3 text-sm ${
                    active ? "bg-white text-black" : "text-white/85 hover:bg-white/10"
                  }`}
                >
                  <CustomerNavIcon name={item.icon} className="h-5 w-5 shrink-0" />
                  {railOpen && <span>{item.label}</span>}
                </Link>
              );
            })}
          </nav>
          <SignOutButton
            signingOut={signingOut}
            onSignOut={signOutNow}
            className="mt-auto h-12 rounded-xl border border-white/15 px-2 text-sm text-white/80 disabled:opacity-50"
          />
        </aside>

        <div className="min-w-0 flex-1">
          <div className="mx-auto w-full max-w-6xl px-4 py-5 pb-24 sm:px-6 sm:py-6 lg:max-w-7xl">{children}</div>
        </div>
      </div>
      <CustomerSupportWidget hidden={mobileOpen} />
    </div>
  );
}

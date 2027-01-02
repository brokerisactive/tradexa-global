import { useEffect, useState, type ReactNode } from "react";
import { Link, Navigate, useRouterState } from "@tanstack/react-router";
import {
  Activity,
  Headphones,
  LayoutDashboard,
  LineChart,
  Menu,
  Radio,
  Settings,
  Shield,
  Users,
  X,
} from "lucide-react";
import { getViewer } from "@/lib/orders.functions";
import type { Viewer } from "@/lib/orders.types";
import { UserButton } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { roleLabel } from "@/lib/role-labels";
import { adminGateRedirect } from "@/lib/admin-access";
import { getInboxNotifications, getSupportBadge } from "@/lib/finance.functions";

type NavItemDef = {
  to: "/admin" | "/admin/admins" | "/admin/clients" | "/admin/signals" | "/admin/activity" | "/admin/finance" | "/admin/support" | "/desk" | "/admin/settings";
  label: string;
  icon: typeof LayoutDashboard;
  match: "exact" | "prefix";
};

const ADMIN_NAV: NavItemDef[] = [
  { to: "/admin", label: "Overview", icon: LayoutDashboard, match: "exact" },
  { to: "/admin/clients", label: "My Clients", icon: Users, match: "prefix" },
  { to: "/admin/signals", label: "Generate Signal", icon: Radio, match: "prefix" },
  { to: "/admin/activity", label: "Client Activity", icon: Activity, match: "prefix" },
  { to: "/admin/finance", label: "Finance", icon: Activity, match: "prefix" },
  { to: "/admin/support", label: "Support", icon: Headphones, match: "prefix" },
  { to: "/desk", label: "Trading Desk", icon: LineChart, match: "prefix" },
  { to: "/admin/settings", label: "Settings", icon: Settings, match: "prefix" },
];

const TECHNICIAN_NAV: NavItemDef[] = [
  { to: "/admin", label: "Overview", icon: LayoutDashboard, match: "exact" },
  { to: "/admin/admins", label: "Manage Admins", icon: Shield, match: "prefix" },
  { to: "/admin/clients", label: "Manage Clients", icon: Users, match: "prefix" },
  { to: "/admin/signals", label: "Generate Signal", icon: Radio, match: "prefix" },
  { to: "/admin/activity", label: "Client Activity", icon: Activity, match: "prefix" },
  { to: "/admin/finance", label: "Finance", icon: Activity, match: "prefix" },
  { to: "/admin/support", label: "Support", icon: Headphones, match: "prefix" },
  { to: "/desk", label: "Trading Desk", icon: LineChart, match: "prefix" },
  { to: "/admin/settings", label: "Settings", icon: Settings, match: "prefix" },
];

function navActive(pathname: string, to: string, match: "exact" | "prefix") {
  if (match === "exact") return pathname === to;
  return pathname === to || pathname.startsWith(`${to}/`);
}

export function AdminShell({
  children,
  accountMenu = true,
  role = "admin",
}: {
  children: ReactNode;
  accountMenu?: boolean;
  role?: "admin" | "technician";
}) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [supportUnread, setSupportUnread] = useState(0);
  const nav = role === "technician" ? TECHNICIAN_NAV : ADMIN_NAV;

  useEffect(() => {
    let live = true;
    function loadBadges() {
      void getInboxNotifications()
        .then((inbox) => {
          if (live) setUnread(inbox.unread);
        })
        .catch(() => {
          if (live) setUnread(0);
        });
      void getSupportBadge()
        .then((badge) => {
          if (live) setSupportUnread(badge.unread);
        })
        .catch(() => {
          if (live) setSupportUnread(0);
        });
    }
    loadBadges();
    const timer = window.setInterval(loadBadges, 20_000);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [pathname]);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <div className="min-h-screen bg-bg text-fg lg:flex">
      <aside className="hidden w-64 shrink-0 flex-col border-r border-border bg-surface lg:flex">
        <SidebarBrand role={role} />
        <nav className="flex flex-1 flex-col gap-1 p-3" aria-label={roleLabel(role)}>
          {nav.map((item) => (
            <NavItem
              key={item.to}
              item={item}
              active={navActive(pathname, item.to, item.match)}
              badge={item.to === "/admin/finance" ? unread : item.to === "/admin/support" ? supportUnread : 0}
            />
          ))}
        </nav>
        {accountMenu && (
          <div className="border-t border-border px-4 py-3">
            <UserButton />
          </div>
        )}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-border bg-bg/95 px-4 py-3 backdrop-blur lg:hidden">
          <button
            type="button"
            className="inline-flex h-11 items-center gap-2 rounded-xl border border-border px-3 text-sm"
            onClick={() => setOpen(true)}
            aria-expanded={open}
            aria-controls="admin-mobile-nav"
          >
            <Menu className="size-4" />
            Menu
          </button>
          <img src="/logo.png" alt="Tradexa Global" className="h-9 w-auto max-w-[140px] object-contain" />
          {accountMenu ? <UserButton /> : <span className="w-11" />}
        </header>

        {open && (
          <div className="fixed inset-0 z-30 lg:hidden">
            <button type="button" className="absolute inset-0 bg-black/60" aria-label="Close menu" onClick={() => setOpen(false)} />
            <aside
              id="admin-mobile-nav"
              className="relative flex h-full w-72 max-w-[85vw] flex-col border-r border-border bg-surface"
            >
              <div className="flex items-center justify-between px-4 py-3">
                <SidebarBrand compact role={role} />
                <button type="button" className="grid size-11 place-items-center rounded-xl border border-border" onClick={() => setOpen(false)}>
                  <X className="size-4" />
                </button>
              </div>
              <nav className="flex flex-1 flex-col gap-1 p-3" aria-label={roleLabel(role)}>
                {nav.map((item) => (
                  <NavItem
              key={item.to}
              item={item}
              active={navActive(pathname, item.to, item.match)}
              badge={item.to === "/admin/finance" ? unread : item.to === "/admin/support" ? supportUnread : 0}
            />
                ))}
              </nav>
            </aside>
          </div>
        )}

        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </div>
  );
}

function SidebarBrand({ compact = false, role = "admin" }: { compact?: boolean; role?: "admin" | "technician" }) {
  return (
    <Link to="/admin" className={`flex items-center gap-3 ${compact ? "" : "border-b border-border px-4 py-4"}`}>
      <img src="/logo.png" alt="" className="h-9 w-auto max-w-[120px] object-contain" />
      <span className="text-xs tracking-widest text-primary uppercase">{roleLabel(role)}</span>
    </Link>
  );
}

function NavItem({
  item,
  active,
  badge = 0,
}: {
  item: NavItemDef;
  active: boolean;
  badge?: number;
}) {
  const Icon = item.icon;
  return (
    <Link
      to={item.to}
      className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm ${
        active ? "bg-primary text-primary-fg" : "text-fg hover:bg-surface-2"
      }`}
    >
      <Icon className="size-4 shrink-0" />
      <span className="flex-1">{item.label}</span>
      {badge > 0 && (
        <span className="grid min-w-5 place-items-center rounded-full bg-down px-1.5 text-[11px] text-white">
          {badge}
        </span>
      )}
    </Link>
  );
}

export function AdminGate({ children }: { children: ReactNode }) {
  const { user, isPending } = useCurrentUserState();
  const userId = user?.id ?? null;
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [ready, setReady] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) {
      setViewer(null);
      setGateError(null);
      setReady(!isPending);
      return;
    }
    let live = true;
    setReady(false);
    setGateError(null);
    void getViewer()
      .then((next) => {
        if (live) setViewer(next);
      })
      .catch((caught) => {
        if (!live) return;
        setViewer(null);
        setGateError(caught instanceof Error ? caught.message : "Could not verify your account.");
      })
      .finally(() => {
        if (live) setReady(true);
      });
    return () => {
      live = false;
    };
  }, [userId, isPending]);

  if (isPending || !ready) {
    return (
      <main className="grid min-h-screen place-items-center bg-bg px-4 text-fg">
        <p className="text-sm text-muted">Checking your session…</p>
      </main>
    );
  }
  if (!user) return <Navigate to="/login" />;
  if (gateError || !viewer) {
    return (
      <main className="grid min-h-screen place-items-center bg-bg px-4 text-fg">
        <p className="text-sm text-muted">{gateError || "Could not verify your account."}</p>
      </main>
    );
  }
  const redirect = adminGateRedirect(viewer.role);
  if (redirect) return <Navigate to={redirect} />;
  return <AdminShell role={viewer.role === "technician" ? "technician" : "admin"}>{children}</AdminShell>;
}

export function money(value: number) {
  return value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function when(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

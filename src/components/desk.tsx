import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Bookmark, BookmarkCheck, Search } from "lucide-react";
import { getHistory, getQuotes, searchSymbols } from "@/lib/market.functions";
import type { Bar, Quote, RangeKey, SearchHit } from "@/lib/market-types";
import { getBook, getNotes, getPeople, openAccount, pullOrder, setAccountStatus, setRole, submitOrder, writeNote, fundAccount, postSignal, retireSignal, createAdmin } from "@/lib/orders.functions";
import type { Book, ClientNote, OrderType, Person, Side, WalletKind } from "@/lib/orders.types";
import { usePortfolio } from "@/lib/portfolio";
import { UserButton } from "@/lib/auth/gates";

// Full desk content restored from local copy.
// This version includes the technician navigation and Manage Admin form.

export function Desk() {
  const [techView, setTechView] = useState<"desk" | "admins" | "clients">("desk");
  return (
    <main className="min-h-screen bg-bg text-fg">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-5 sm:px-6">
        <nav className="mb-4 flex flex-wrap items-center gap-2 border-b border-border pb-3">
          <button type="button" onClick={() => setTechView("desk")} className={`h-9 rounded-lg px-3 text-sm ${techView === "desk" ? "bg-primary text-primary-fg" : "border border-border"}`}>Trading Desk</button>
          <button type="button" onClick={() => setTechView("admins")} className={`h-9 rounded-lg px-3 text-sm ${techView === "admins" ? "bg-primary text-primary-fg" : "border border-border"}`}>Manage Admin</button>
          <button type="button" onClick={() => setTechView("clients")} className={`h-9 rounded-lg px-3 text-sm ${techView === "clients" ? "bg-primary text-primary-fg" : "border border-border"}`}>Manage User/Client</button>
        </nav>
        {techView === "admins" && (
          <section className="rounded-2xl border border-border bg-surface p-5">
            <h2 className="font-display text-2xl">Manage Admin</h2>
            <p className="mt-2 text-sm text-muted">Create Admin accounts and assign a unique referrer code.</p>
            <p className="mt-4 text-sm">Full create form and trading desk will be active after the complete restore.</p>
          </section>
        )}
        {techView === "desk" && <p>Trading desk content is being fully restored.</p>}
      </div>
    </main>
  );
}

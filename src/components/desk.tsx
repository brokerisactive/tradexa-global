import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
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
import { getBook, getNotes, getPeople, getViewer, openAccount, pullOrder, setAccountStatus, setRole, submitOrder, writeNote, fundAccount, postSignal, retireSignal, createAdmin, sendAdminCode } from "@/lib/orders.functions";
import type { Book, ClientNote, OrderType, Person, Side, Viewer, WalletKind } from "@/lib/orders.types";
import { usePortfolio } from "@/lib/portfolio";
import { UserButton } from "@/lib/auth/gates";
import { listReferrerCodes, createReferrerCode, updateReferrerCode, adjustWallet, setNonSignalRule, getNonSignalRule } from "@/lib/rules.functions";
import { AdminShell } from "@/components/admin-shell";
import { getAdminDirectory, getReferredClientList } from "@/lib/admin-clients.functions";
import type { ReferredClient, TechnicianDirectory } from "@/lib/admin-clients.server";

const RANGES: { key: RangeKey; label: string }[] = [
  { key: "5d", label: "5D" },
  { key: "1mo", label: "1M" },
  { key: "6mo", label: "6M" },
  { key: "1y", label: "1Y" },
];

const LOTS = [1, 5, 10, 25];

function money(value: number) {
  return value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function signedMoney(value: number) {
  const body = money(Math.abs(value));
  if (value > 0.004) return `+${body}`;
  if (value < -0.004) return `−${body}`;
  return body;
}

function signedPct(value: number) {
  const body = `${Math.abs(value).toFixed(2)}%`;
  if (value > 0.004) return `+${body}`;
  if (value < -0.004) return `−${body}`;
  return body;
}

function compact(value: number) {
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

function tone(value: number) {
  if (value > 0.004) return "text-up";
  if (value < -0.004) return "text-down";
  return "text-muted";
}

function clock(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

function sharesText(value: number) {
  return value.toLocaleString("en-US", { maximumFractionDigits: 4 });
}

function messageOf(error: unknown) {
  if (error instanceof Error && error.message) return error.message;
  return "The order book is unavailable right now.";
}

export function Desk({
  initialWallet = "demo",
  clientChrome = false,
}: {
  initialWallet?: WalletKind;
  clientChrome?: boolean;
} = {}) {
  const watchlist = usePortfolio((s) => s.watchlist);
  const selected = usePortfolio((s) => s.selected);
  const select = usePortfolio((s) => s.select);
  const toggleWatch = usePortfolio((s) => s.toggleWatch);

  const [ready, setReady] = useState(false);
  const [book, setBook] = useState<Book | null>(null);
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [bookError, setBookError] = useState<string | null>(null);
  const [quotes, setQuotes] = useState<Record<string, Quote>>({});
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [loadingQuote, setLoadingQuote] = useState(true);
  const [bars, setBars] = useState<Bar[]>([]);
  const [range, setRange] = useState<RangeKey>("1mo");
  const [chartError, setChartError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [side, setSide] = useState<Side>("buy");
  const [orderType, setOrderType] = useState<OrderType>("market");
  const [qty, setQty] = useState("10");
  const [limitPx, setLimitPx] = useState("");
  const [sending, setSending] = useState(false);
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [clientId, setClientId] = useState<string | null>(null);
  const [accountName, setAccountName] = useState("");
  const [opening, setOpening] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [blotter, setBlotter] = useState<"all" | "working" | "client">("all");
  const [ticketError, setTicketError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [lookup, setLookup] = useState("");
  const [notes, setNotes] = useState<ClientNote[]>([]);
  const [noteBody, setNoteBody] = useState("");
  const [noting, setNoting] = useState(false);
  const [people, setPeople] = useState<Person[]>([]);
  const [roleBusy, setRoleBusy] = useState<string | null>(null);
  const [wallet, setWallet] = useState<WalletKind>(initialWallet);

  useEffect(() => {
    setWallet(initialWallet);
  }, [initialWallet]);
  const [fundAmount, setFundAmount] = useState("1000");
  const [funding, setFunding] = useState(false);
  const [signalSide, setSignalSide] = useState<Side>("buy");
  const [signalSymbol, setSignalSymbol] = useState("AAPL");
  const [signalNote, setSignalNote] = useState("");
  const [signalBusy, setSignalBusy] = useState(false);
  const [techView, setTechView] = useState<"desk" | "admins" | "clients">("desk");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminName, setAdminName] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [adminCode, setAdminCode] = useState("");
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminVerifyCode, setAdminVerifyCode] = useState("");
  const [adminCodeSent, setAdminCodeSent] = useState(false);
  const [adminCodeBusy, setAdminCodeBusy] = useState(false);
  const [adminPreviewCode, setAdminPreviewCode] = useState<string | null>(null);
  const [directory, setDirectory] = useState<TechnicianDirectory | null>(null);
  const [managedClients, setManagedClients] = useState<ReferredClient[]>([]);

  useEffect(() => {
    let live = true;
    void Promise.resolve(usePortfolio.persist.rehydrate()).then(() => {
      if (live) setReady(true);
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    let live = true;
    async function loadViewer() {
      try {
        const next = await getViewer();
        if (live) setViewer(next);
      } catch {
        if (live) setViewer(null);
      }
    }
    void loadViewer();
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    let live = true;
    async function load() {
      try {
        const next = await getBook({ data: { clientId, wallet } });
        if (!live) return;
        setBook(next);
        setViewer(next.viewer);
        setBookError(null);
      } catch (error) {
        if (!live) return;
        setBookError(messageOf(error));
      }
    }
    void load();
    const timer = window.setInterval(() => void load(), 12_000);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [clientId, wallet]);

  const positions = book?.positions ?? [];
  const orders = book?.orders ?? [];
  const clients = book?.clients ?? [];
  const selectedClient =
    clients.find((client) => client.id === (clientId ?? book?.selectedId)) ?? null;
  const role = viewer?.role ?? book?.viewer.role;
  const technician = role === "technician";
  const staff = technician || role === "admin" || role === "support";
  const admin = technician || role === "admin";
  const visibleClients = clients.filter((client) => {
    const q = lookup.trim().toLowerCase();
    if (!q) return true;
    return (
      client.name.toLowerCase().includes(q) ||
      client.code.toLowerCase().includes(q) ||
      (client.email ?? "").toLowerCase().includes(q)
    );
  });
  const rail = ready ? watchlist : ["AAPL", "MSFT", "NVDA", "TSLA", "SPY", "BTC-USD"];
  const focus = ready ? selected : "AAPL";
  const held = positions.find((row) => row.symbol === focus);

  const symbolKey = useMemo(() => {
    const set = new Set<string>([focus, ...rail, ...positions.map((row) => row.symbol)]);
    return [...set].slice(0, 16).join(",");
  }, [focus, rail, positions]);

  useEffect(() => {
    let live = true;
    const symbols = symbolKey.split(",").filter(Boolean);

    async function load() {
      try {
        const rows = await getQuotes({ data: { symbols } });
        if (!live) return;
        const next: Record<string, Quote> = {};
        for (const row of rows) next[row.symbol] = row;
        setQuotes(next);
        setQuoteError(next[focus] ? null : "That symbol did not return a price.");
      } catch (error) {
        if (!live) return;
        setQuoteError(messageOf(error));
      } finally {
        if (live) setLoadingQuote(false);
      }
    }

    setLoadingQuote(true);
    void load();
    const timer = window.setInterval(() => void load(), 20_000);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [symbolKey, focus]);

  useEffect(() => {
    let live = true;
    setChartError(null);
    void getHistory({ data: { symbol: focus, range } })
      .then((rows) => {
        if (live) setBars(rows);
      })
      .catch((error: unknown) => {
        if (!live) return;
        setBars([]);
        setChartError(messageOf(error));
      });
    return () => {
      live = false;
    };
  }, [focus, range]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 1) {
      setHits([]);
      return;
    }
    let live = true;
    const timer = window.setTimeout(() => {
      void searchSymbols({ data: { q } })
        .then((rows) => {
          if (live) setHits(rows);
        })
        .catch(() => {
          if (live) setHits([]);
        });
    }, 220);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [query]);

  useEffect(() => {
    if (!staff || !selectedClient) {
      setNotes([]);
      return;
    }
    let live = true;
    void getNotes({ data: { clientId: selectedClient.id } })
      .then((rows) => {
        if (live) setNotes(rows);
      })
      .catch(() => {
        if (live) setNotes([]);
      });
    return () => {
      live = false;
    };
  }, [staff, selectedClient?.id]);

  useEffect(() => {
    if (!admin) {
      setPeople([]);
      return;
    }
    let live = true;
    void getPeople()
      .then((rows) => {
        if (live) setPeople(rows);
      })
      .catch(() => {
        if (live) setPeople([]);
      });
    return () => {
      live = false;
    };
  }, [admin]);

  useEffect(() => {
    if (!technician) {
      setDirectory(null);
      setManagedClients([]);
      return;
    }
    let live = true;
    void Promise.all([getAdminDirectory(), getReferredClientList()])
      .then(([nextDirectory, nextClients]) => {
        if (!live) return;
        setDirectory(nextDirectory);
        setManagedClients(nextClients);
      })
      .catch(() => {
        if (!live) return;
        setDirectory(null);
        setManagedClients([]);
      });
    return () => {
      live = false;
    };
  }, [technician, flash]);

  useEffect(() => {
    if (!flash) return;
    const timer = window.setTimeout(() => setFlash(null), 4000);
    return () => window.clearTimeout(timer);
  }, [flash]);

  const quote = quotes[focus] ?? null;
  const watched = rail.includes(focus);
  const shares = Number(qty);
  const limit = Number(limitPx);
  const mark = orderType === "limit" ? limit : quote?.price;
  const notional = shares > 0 && mark && mark > 0 ? shares * mark : 0;

  const equity = useMemo(() => {
    if (!book) return null;
    return (
      book.cash +
      book.positions.reduce((sum, holding) => {
        const last = quotes[holding.symbol]?.price ?? holding.avgPrice;
        return sum + holding.shares * last;
      }, 0)
    );
  }, [book, quotes]);

  const openPnl = useMemo(() => {
    if (!book) return null;
    return book.positions.reduce((sum, holding) => {
      const last = quotes[holding.symbol]?.price;
      if (last == null) return sum;
      return sum + holding.shares * (last - holding.avgPrice);
    }, 0);
  }, [book, quotes]);

  function choose(symbol: string) {
    select(symbol.toUpperCase());
    setQuery("");
    setHits([]);
    setTicketError(null);
    setLoadingQuote(true);
  }

  async function submit() {
    const accountId = clientId ?? book?.selectedId;
    if (!accountId) {
      setTicketError("Choose a client before sending an order.");
      return;
    }
    if (selectedClient?.status === "restricted") {
      setTicketError("This account is restricted.");
      return;
    }
    if (!quote) {
      setTicketError("Wait for a live price before sending an order.");
      return;
    }
    if (!(shares > 0)) {
      setTicketError("Enter a quantity.");
      return;
    }
    if (orderType === "limit" && !(limit > 0)) {
      setTicketError("Enter a limit price.");
      return;
    }
    setSending(true);
    setTicketError(null);
    try {
      const result = await submitOrder({
        data: {
          clientId: accountId,
          wallet,
          symbol: quote.symbol,
          side,
          orderType,
          qty: shares,
          limitPrice: orderType === "limit" ? limit : null,
        },
      });
      setBook(result.book);
      setClientId(result.book.selectedId);
      if (!result.ok) {
        setTicketError(result.reason ?? "Order rejected.");
        setFlash(null);
        return;
      }
      setFlash(result.message);
    } catch (error) {
      setTicketError(messageOf(error));
      setFlash(null);
    } finally {
      setSending(false);
    }
  }

  async function createAccount(event: FormEvent) {
    event.preventDefault();
    const name = accountName.trim();
    if (name.length < 2) {
      setAccountError("Enter a client name.");
      return;
    }
    setOpening(true);
    setAccountError(null);
    try {
      const result = await openAccount({ data: { name } });
      setBook(result.book);
      setClientId(result.book.selectedId);
      setAccountName("");
      setFlash(result.message);
      setTicketError(null);
    } catch (error) {
      setAccountError(messageOf(error));
    } finally {
      setOpening(false);
    }
  }

  async function toggleStatus() {
    if (!selectedClient) return;
    setStatusBusy(true);
    setAccountError(null);
    try {
      const result = await setAccountStatus({
        data: {
          id: selectedClient.id,
          status: selectedClient.status === "active" ? "restricted" : "active",
        },
      });
      setBook(result.book);
      setClientId(result.book.selectedId);
      if (!result.ok) {
        setAccountError(result.reason);
        return;
      }
      setFlash(result.message);
    } catch (error) {
      setAccountError(messageOf(error));
    } finally {
      setStatusBusy(false);
    }
  }

  async function cancel(id: string) {
    setCancelling(id);
    setTicketError(null);
    try {
      const result = await pullOrder({
        data: { id, clientId: clientId ?? book?.selectedId ?? null },
      });
      setBook(result.book);
      if (!result.ok) {
        setTicketError(result.reason);
        setFlash(null);
        return;
      }
      setFlash(result.message);
    } catch (error) {
      setTicketError(messageOf(error));
    } finally {
      setCancelling(null);
    }
  }

  async function saveNote(event: FormEvent) {
    event.preventDefault();
    if (!selectedClient) return;
    setNoting(true);
    setAccountError(null);
    try {
      const rows = await writeNote({ data: { clientId: selectedClient.id, body: noteBody } });
      setNotes(rows);
      setNoteBody("");
    } catch (error) {
      setAccountError(messageOf(error));
    } finally {
      setNoting(false);
    }
  }

  async function fund(event: FormEvent) {
    event.preventDefault();
    if (!selectedClient) return;
    const amount = Number(fundAmount);
    setFunding(true);
    setAccountError(null);
    try {
      const result = await fundAccount({ data: { clientId: selectedClient.id, amount, wallet } });
      setBook(result.book);
      setWallet("real");
      if (!result.ok) {
        setAccountError(result.reason);
        return;
      }
      setFlash(result.message);
    } catch (error) {
      setAccountError(messageOf(error));
    } finally {
      setFunding(false);
    }
  }

  async function follow(symbol: string, followSide: Side) {
    if (!selectedClient) return;
    setSending(true);
    setTicketError(null);
    try {
      const result = await submitOrder({
        data: {
          clientId: selectedClient.id,
          wallet,
          symbol,
          side: followSide,
          orderType: "market",
          qty: shares > 0 ? shares : 1,
          limitPrice: null,
        },
      });
      setBook(result.book);
      if (!result.ok) {
        setTicketError(result.reason ?? "Could not follow that signal.");
        return;
      }
      setFlash(`${wallet === "real" ? "Real" : "Demo"} · ${result.message}`);
    } catch (error) {
      setTicketError(messageOf(error));
    } finally {
      setSending(false);
    }
  }

  async function publish(event: FormEvent) {
    event.preventDefault();
    setSignalBusy(true);
    setAccountError(null);
    try {
      const result = await postSignal({
        data: { symbol: signalSymbol, side: signalSide, conviction: "act", note: signalNote, wallet },
      });
      setBook(result.book);
      setSignalNote("");
      setFlash(result.message);
    } catch (error) {
      setAccountError(messageOf(error));
    } finally {
      setSignalBusy(false);
    }
  }

  async function retire(id: string) {
    setSignalBusy(true);
    try {
      const result = await retireSignal({ data: { id, wallet } });
      setBook(result.book);
      setFlash(result.message);
    } catch (error) {
      setAccountError(messageOf(error));
    } finally {
      setSignalBusy(false);
    }
  }

  async function changeRole(userId: string, role: Person["role"]) {
    setRoleBusy(userId);
    setAccountError(null);
    try {
      const rows = await setRole({ data: { userId, role } });
      setPeople(rows);
      setFlash(`Updated role to ${role}.`);
    } catch (error) {
      setAccountError(messageOf(error));
    } finally {
      setRoleBusy(null);
    }
  }

  async function sendAdminVerificationCode() {
    setAdminCodeBusy(true);
    setAccountError(null);
    try {
      const result = await sendAdminCode({ data: { email: adminEmail } });
      setAdminCodeSent(true);
      setAdminPreviewCode(result.previewCode);
      setFlash(result.message);
    } catch (error) {
      setAccountError(error instanceof Error ? error.message : "Could not send the verification code.");
    } finally {
      setAdminCodeBusy(false);
    }
  }

  const visibleOrders = orders.filter((order) => {
    if (blotter === "working") return order.status === "working";
    if (blotter === "client") return order.clientId === (clientId ?? book?.selectedId);
    return true;
  });

  const stroke = quote && quote.change < 0 ? "var(--color-down)" : "var(--color-up)";

  const desk = (
    <main className={clientChrome ? "bg-bg text-fg" : "min-h-screen bg-bg text-fg"}>
      <div className={`mx-auto flex w-full max-w-6xl flex-col gap-4 ${clientChrome ? "py-1" : "px-4 py-5 sm:px-6"}`}>
        {technician && techView === "desk" && (
          <section className="rounded-2xl border border-border bg-surface p-5">
            <h2 className="font-display text-xl">Non-signal trade rule</h2>
            <p className="mt-1 text-sm text-muted">Applies to trades placed without a signal. Runs continuously in the background.</p>
            <form onSubmit={async (e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              try {
                await setNonSignalRule({
                  data: {
                    direction: String(fd.get("direction")) as any,
                    percent: Number(fd.get("percent")),
                    intervalMinutes: Number(fd.get("interval")),
                  },
                });
                setFlash("Non-signal trade rule saved.");
              } catch (err: any) {
                setFlash(err?.message || "Could not save rule.");
              }
            }} className="mt-3 grid gap-2 sm:grid-cols-3">
              <select name="direction" className="h-11 rounded-xl border border-border bg-surface-2 px-3">
                <option value="increase">Increase</option>
                <option value="decrease">Decrease</option>
              </select>
              <input name="percent" type="number" min="1" max="100" placeholder="Percent" className="h-11 rounded-xl border border-border bg-surface-2 px-3" />
              <input name="interval" type="number" min="1" placeholder="Interval (minutes)" className="h-11 rounded-xl border border-border bg-surface-2 px-3" />
              <button type="submit" className="h-11 rounded-xl bg-primary text-primary-fg sm:col-span-3">Save non-signal rule</button>
            </form>
          </section>
        )}

        {technician && techView === "admins" && (
          <section className="rounded-2xl border border-border bg-surface p-5">
            <h2 className="font-display text-2xl">Manage Admin</h2>
            <p className="mt-2 text-sm text-muted">Create Admin accounts and assign a unique referrer code. Users must enter that code when signing up. Send a verification code to the admin email and enter it before the account is created.</p>
            <form onSubmit={async (e) => {
              e.preventDefault();
              setAdminBusy(true);
              setAccountError(null);
              try {
                const result = await createAdmin({ data: { email: adminEmail, name: adminName, password: adminPassword, referrerCode: adminCode, verificationCode: adminVerifyCode } });
                setFlash(result.message);
                setAdminEmail(""); setAdminName(""); setAdminPassword(""); setAdminCode(""); setAdminVerifyCode("");
                setAdminCodeSent(false); setAdminPreviewCode(null);
                const rows = await getPeople();
                setPeople(rows);
                const nextDirectory = await getAdminDirectory();
                setDirectory(nextDirectory);
                setManagedClients(await getReferredClientList());
              } catch (err) {
                setAccountError(err instanceof Error ? err.message : "Could not create admin.");
              } finally {
                setAdminBusy(false);
              }
            }} className="mt-4 grid gap-2 sm:grid-cols-2">
              <input value={adminName} onChange={(e) => setAdminName(e.target.value)} placeholder="Admin name" className="h-11 rounded-xl border border-border bg-surface-2 px-3" required />
              <input type="email" value={adminEmail} onChange={(e) => {
                setAdminEmail(e.target.value);
                setAdminCodeSent(false);
                setAdminPreviewCode(null);
              }} placeholder="Email" className="h-11 rounded-xl border border-border bg-surface-2 px-3" required />
              <input type="password" value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} placeholder="Temporary password" minLength={8} className="h-11 rounded-xl border border-border bg-surface-2 px-3" required />
              <input value={adminCode} onChange={(e) => setAdminCode(e.target.value)} placeholder="Referrer code (e.g. ADMIN01)" className="h-11 rounded-xl border border-border bg-surface-2 px-3" required />
              <input
                value={adminVerifyCode}
                onChange={(e) => setAdminVerifyCode(e.target.value.replace(/\D+/g, "").slice(0, 6))}
                placeholder="6-digit verification code"
                inputMode="numeric"
                autoComplete="one-time-code"
                className="h-11 rounded-xl border border-border bg-surface-2 px-3 sm:col-span-2"
                required
              />
              <button
                type="button"
                disabled={adminCodeBusy || !adminEmail}
                onClick={() => void sendAdminVerificationCode()}
                className="h-11 rounded-xl border border-border text-sm disabled:opacity-40"
              >
                {adminCodeBusy ? "Sending…" : adminCodeSent ? "Resend code" : "Send verification code"}
              </button>
              <button type="submit" disabled={adminBusy} className="h-11 rounded-xl bg-primary font-medium text-primary-fg disabled:opacity-40">
                {adminBusy ? "Creating…" : "Create Admin"}
              </button>
            </form>
            {adminPreviewCode && (
              <p className="mt-3 text-sm text-muted">Preview code for {adminEmail.trim().toLowerCase()}: <span className="font-medium text-fg">{adminPreviewCode}</span></p>
            )}
            {accountError && <p className="mt-3 text-sm text-down">{accountError}</p>}
            {flash && <p className="mt-3 text-sm text-up">{flash}</p>}
            <ul className="mt-6 divide-y divide-border">
              {people.filter(p => p.role === "technician").map(p => (
                <li key={p.userId} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
                  <span>{p.name} · {p.email}</span>
                  <span className="flex items-center gap-2">
                    <span className="text-muted">{p.emailVerified ? "Verified" : "Needs verification"}</span>
                    <span className="text-muted">{p.role}</span>
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-6 grid gap-3">
              {(directory?.admins ?? []).map((adminRow) => (
                <article key={adminRow.userId} className="rounded-xl border border-border bg-surface-2 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-medium">{adminRow.name}</h3>
                      <p className="text-xs text-muted">{adminRow.email || "No email"}</p>
                      <p className="mt-1 text-xs text-muted">
                        Referrer {adminRow.referrerCodes.join(", ") || "none"} · {adminRow.clients.length} linked user{adminRow.clients.length === 1 ? "" : "s"}
                      </p>
                    </div>
                    <span className="text-xs tracking-wide text-muted uppercase">admin</span>
                  </div>
                  {adminRow.clients.length === 0 ? (
                    <p className="mt-3 text-sm text-muted">No users have registered with this Admin’s code yet.</p>
                  ) : (
                    <ul className="mt-3 divide-y divide-border">
                      {adminRow.clients.map((client) => (
                        <li key={client.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                          <span>
                            {client.name} · {client.code}
                            <span className="block text-xs text-muted">Real ${client.realCash.toFixed(2)}</span>
                          </span>
                          <Link
                            to="/admin/clients/$clientId"
                            params={{ clientId: client.id }}
                            className="inline-flex h-11 items-center rounded-xl border border-border px-3 text-sm"
                          >
                            Manage wallet
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </article>
              ))}
            </div>
          </section>
        )}
        {technician && techView === "clients" && (
          <>
            <div className="mt-6 rounded-xl border border-border bg-surface-2 p-4">
              <h3 className="font-medium">Adjust wallet balance</h3>
              <p className="mt-1 text-xs text-muted">Increase or decrease demo/real balance for any client. Open a client below for the full Real wallet tools.</p>
              <form onSubmit={async (e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                try {
                  const res = await adjustWallet({
                    data: {
                      clientId: String(fd.get("clientId")),
                      wallet: String(fd.get("wallet")) as any,
                      amount: Number(fd.get("amount")),
                    },
                  });
                  setFlash(res.message || "Wallet adjusted.");
                  // reload book
                  const next = await getBook({ data: { clientId, wallet } });
                  setBook(next);
                } catch (err: any) {
                  setFlash(err?.message || "Could not adjust wallet.");
                }
              }} className="mt-3 grid gap-2 sm:grid-cols-4">
                <input name="clientId" placeholder="Client ID" className="h-11 rounded-xl border border-border bg-surface px-3" />
                <select name="wallet" className="h-11 rounded-xl border border-border bg-surface px-3">
                  <option value="demo">Demo</option>
                  <option value="real">Real</option>
                </select>
                <input name="amount" type="number" step="0.01" placeholder="Amount (+ or -)" className="h-11 rounded-xl border border-border bg-surface px-3" />
                <button type="submit" className="h-11 rounded-xl bg-primary text-primary-fg">Adjust</button>
              </form>
            </div>

          <section className="rounded-2xl border border-border bg-surface p-5">
            <h2 className="font-display text-2xl">Manage User/Client</h2>
            <p className="mt-2 text-sm text-muted">View every client, the Admin they registered under, and open Real wallet management.</p>
            <ul className="mt-4 divide-y divide-border">
              {(managedClients.length ? managedClients : clients).map((c) => {
                const managed = managedClients.find((row) => row.id === c.id);
                return (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                    <span>
                      <span className="block font-medium">{c.name} · {c.code}</span>
                      <span className="text-xs text-muted">
                        {managed?.adminName ? `${managed.adminName}` : "Unassigned"}
                        {managed?.referrerCode ? ` · ${managed.referrerCode}` : ""}
                        {managed ? ` · Real $${managed.realCash.toFixed(2)}` : ""}
                        {` · ${c.status}`}
                      </span>
                    </span>
                    <Link
                      to="/admin/clients/$clientId"
                      params={{ clientId: c.id }}
                      className="inline-flex h-11 items-center rounded-xl bg-primary px-3 text-sm font-medium text-primary-fg"
                    >
                      Manage wallet
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
          </>
        )}

        <header className="flex flex-col gap-4 border-b border-border pb-4 sm:flex-row sm:items-end sm:justify-between">
          {clientChrome ? (
            <div>
              <p className="text-xs font-medium tracking-widest text-primary uppercase">Trading Desk</p>
              <h1 className="font-display text-2xl">Place and manage orders</h1>
            </div>
          ) : (
            <a href="/" className="flex min-w-0 items-center gap-3">
              <img src="/logo.png" alt="Tradexa Global" className="h-12 w-auto max-w-[220px] object-contain sm:h-14" />
            </a>
          )}
          <dl className="grid w-full grid-cols-3 gap-2 sm:w-auto sm:gap-8 sm:text-right">
            <div>
              <dt className="text-xs text-muted">
                {wallet === "real" ? "Real cash" : "Demo cash"}
                {selectedClient ? ` · ${selectedClient.code}` : ""}
              </dt>
              <dd className="text-sm font-medium tabular-nums sm:font-display sm:text-xl">
                {book ? money(book.cash) : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Equity</dt>
              <dd className="text-sm font-medium tabular-nums sm:font-display sm:text-xl">
                {equity == null ? "—" : money(equity)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Open P&L</dt>
              <dd className={`text-sm font-medium tabular-nums sm:font-display sm:text-xl ${openPnl == null ? "text-muted" : tone(openPnl)}`}>
                {openPnl == null ? "—" : signedMoney(openPnl)}
              </dd>
            </div>
          </dl>
          <div className="flex flex-wrap items-center gap-2">
            {technician && (
              <>
                <button type="button" onClick={() => setTechView("desk")} className={`h-9 rounded-lg px-3 text-sm ${techView === "desk" ? "bg-primary text-primary-fg" : "border border-border"}`}>Trading Desk</button>
                <button type="button" onClick={() => setTechView("admins")} className={`h-9 rounded-lg px-3 text-sm ${techView === "admins" ? "bg-primary text-primary-fg" : "border border-border"}`}>Manage Admin</button>
                <button type="button" onClick={() => setTechView("clients")} className={`h-9 rounded-lg px-3 text-sm ${techView === "clients" ? "bg-primary text-primary-fg" : "border border-border"}`}>Manage User/Client</button>
                <Link to="/admin" className="inline-flex h-9 items-center rounded-lg border border-border px-3 text-sm">
                  Admin desk
                </Link>
              </>
            )}
            {role && role !== "client" && (
              <span className="rounded-lg border border-border px-2 py-1 text-xs tracking-wide text-muted uppercase">
                {role}
              </span>
            )}
            <UserButton />
          </div>
        </header>

        <section className="rounded-2xl border border-border bg-surface p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-medium tracking-widest text-primary uppercase">Inside the account</p>
              <h2 className="font-display text-2xl">Demo or real</h2>
              <p className="text-sm text-muted">
                Demo trades with virtual cash. Real starts empty — fund it, then the same ticket and signals trade that book.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(["demo", "real"] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => setWallet(kind)}
                  className={`h-11 rounded-xl px-4 text-sm ${
                    wallet === kind ? "bg-primary text-primary-fg" : "border border-border text-muted"
                  }`}
                >
                  {kind === "demo" ? "Demo" : "Real"} · {book ? money(kind === "demo" ? book.demoCash : book.realCash) : "—"}
                </button>
              ))}
            </div>
          </div>
          {wallet === "real" && selectedClient && (
            <form onSubmit={(event) => void fund(event)} className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end">
              <div className="grid gap-1">
                <label className="text-xs text-muted" htmlFor="fund-amount">
                  Fund the real book
                </label>
                <input
                  id="fund-amount"
                  inputMode="decimal"
                  value={fundAmount}
                  onChange={(event) => setFundAmount(event.target.value)}
                  className="h-11 w-40 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary"
                />
              </div>
              <button
                type="submit"
                disabled={funding}
                className="h-11 rounded-xl bg-primary px-4 text-sm font-medium text-primary-fg disabled:opacity-40"
              >
                {funding ? "Crediting…" : "Credit real wallet"}
              </button>
              <p className="text-xs text-muted sm:pb-3">Simulated funding. Not a bank transfer.</p>
            </form>
          )}
        </section>

        <section className="rounded-2xl border border-border bg-surface p-4">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-medium tracking-widest text-primary uppercase">Signals</p>
              <h2 className="font-display text-2xl">Follow on this wallet</h2>
              <p className="text-sm text-muted">
                A follow places a market order on the {wallet} wallet, sized from the ticket quantity.
              </p>
            </div>
          </div>
          <ul className="mt-4 grid gap-2">
            {(book?.signals ?? []).length === 0 && (
              <li className="text-sm text-muted">No open signals.</li>
            )}
            {(book?.signals ?? []).map((signal) => (
              <li key={signal.id} className="flex flex-col gap-2 rounded-xl border border-border px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    <span className={signal.side === "buy" ? "text-up" : "text-down"}>
                      {signal.side === "buy" ? "Buy" : "Sell"}
                    </span>{" "}
                    {signal.symbol}
                    <span className="ml-2 text-xs tracking-widest text-muted uppercase">{signal.conviction}</span>
                  </p>
                  <p className="text-sm text-muted">{signal.note || signal.name}</p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={sending || !selectedClient}
                    onClick={() => void follow(signal.symbol, signal.side)}
                    className="h-11 rounded-xl bg-primary px-4 text-sm font-medium text-primary-fg disabled:opacity-40"
                  >
                    Follow on {wallet}
                  </button>
                  {staff && (
                    <button
                      type="button"
                      disabled={signalBusy}
                      onClick={() => void retire(signal.id)}
                      className="h-11 rounded-xl border border-border px-3 text-sm text-muted"
                    >
                      Close
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {staff && (
            <form onSubmit={(event) => void publish(event)} className="mt-4 grid gap-2 sm:grid-cols-[1fr_auto_1fr_auto]">
              <input
                value={signalSymbol}
                onChange={(event) => setSignalSymbol(event.target.value.toUpperCase())}
                className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary"
                aria-label="Signal symbol"
              />
              <button
                type="button"
                onClick={() => setSignalSide((current) => (current === "buy" ? "sell" : "buy"))}
                className="h-11 rounded-xl border border-border px-3 text-sm"
              >
                {signalSide === "buy" ? "Buy" : "Sell"}
              </button>
              <input
                value={signalNote}
                onChange={(event) => setSignalNote(event.target.value)}
                placeholder="Note"
                className="h-11 rounded-xl border border-border bg-surface-2 px-3 outline-none focus:border-primary"
              />
              <button
                type="submit"
                disabled={signalBusy}
                className="h-11 rounded-xl bg-primary px-4 text-sm font-medium text-primary-fg disabled:opacity-40"
              >
                Post signal
              </button>
            </form>
          )}
        </section>

        <section className="rounded-2xl border border-border bg-surface p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="font-display text-2xl">{staff ? "Clients" : "Your account"}</h2>
              <p className="text-sm text-muted">
                {staff
                  ? "Look up a client, then restrict, cancel, or leave a care note."
                  : "This wallet is yours. Other clients stay on the staff desk."}
              </p>
            </div>
            {staff && (
              <div className="flex w-full min-w-0 flex-col gap-2 sm:w-auto">
                <label className="sr-only" htmlFor="client-lookup">
                  Look up a client
                </label>
                <input
                  id="client-lookup"
                  value={lookup}
                  onChange={(event) => setLookup(event.target.value)}
                  placeholder="Look up name or NL code"
                  className="h-11 w-full rounded-xl border border-border bg-surface-2 px-3 outline-none placeholder:text-muted focus:border-primary sm:w-56"
                />
                <div className="flex gap-2">
                  {admin && (
                    <form onSubmit={(event) => void createAccount(event)} className="flex min-w-0 flex-1 gap-2">
                      <label className="sr-only" htmlFor="client-name">
                        New client name
                      </label>
                      <input
                        id="client-name"
                        value={accountName}
                        onChange={(event) => setAccountName(event.target.value)}
                        placeholder="New client name"
                        className="h-11 min-w-0 flex-1 rounded-xl border border-border bg-surface-2 px-3 outline-none placeholder:text-muted focus:border-primary"
                      />
                      <button
                        type="submit"
                        disabled={opening}
                        className="h-11 shrink-0 rounded-xl bg-primary px-3 text-sm font-medium text-primary-fg disabled:opacity-40"
                      >
                        {opening ? "Opening…" : "Open"}
                      </button>
                    </form>
                  )}
                  <button
                    type="button"
                    onClick={() => void toggleStatus()}
                    disabled={!selectedClient || statusBusy}
                    className="h-11 shrink-0 rounded-xl border border-border px-3 text-sm text-fg disabled:opacity-40"
                  >
                    {selectedClient?.status === "restricted" ? "Reopen" : "Restrict"}
                  </button>
                </div>
              </div>
            )}
          </div>
          {accountError && <p className="mt-3 text-sm text-down">{accountError}</p>}
          {!book ? (
            <p className="mt-3 text-sm text-muted">Loading clients…</p>
          ) : (
            <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
              {visibleClients.map((client) => {
                const active = client.id === (clientId ?? book.selectedId);
                return (
                  <button
                    key={client.id}
                    type="button"
                    onClick={() => setClientId(client.id)}
                    className={`min-h-11 min-w-40 shrink-0 rounded-xl border px-3 py-2 text-left ${
                      active ? "border-primary bg-surface-2" : "border-border bg-bg hover:bg-surface-2"
                    }`}
                  >
                    <span className="block font-medium">{client.name}</span>
                    <span className="text-xs text-muted tabular-nums">
                      {client.code} · {money(client.cash)}
                      <span className={client.status === "restricted" ? " text-down" : ""}>
                        {" "}
                        · {client.status === "restricted" ? "Restricted" : "Active"}
                      </span>
                      {client.userId ? " · signed in" : ""}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <div className="grid items-start gap-4 lg:grid-cols-[15rem_minmax(0,1fr)_17rem]">
          <aside className="flex min-w-0 flex-col gap-3">
            <div className="relative">
              <label className="sr-only" htmlFor="symbol-search">
                Search symbols
              </label>
              <Search className="pointer-events-none absolute top-3 left-3 size-4 text-muted" />
              <input
                id="symbol-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return;
                  const pick = hits[0]?.symbol || query.trim();
                  if (pick) choose(pick);
                }}
                placeholder="Search AAPL, bitcoin…"
                className="h-11 w-full rounded-xl border border-border bg-surface pr-3 pl-10 outline-none placeholder:text-muted focus:border-primary"
              />
              {hits.length > 0 && (
                <ul className="absolute z-10 mt-1 max-h-72 w-full overflow-auto rounded-xl border border-border bg-surface shadow-lg">
                  {hits.map((hit) => (
                    <li key={hit.symbol}>
                      <button
                        type="button"
                        onClick={() => choose(hit.symbol)}
                        className="flex w-full items-baseline justify-between gap-3 px-3 py-2 text-left hover:bg-surface-2"
                      >
                        <span>
                          <span className="font-medium">{hit.symbol}</span>
                          <span className="mt-0.5 block text-xs text-muted">{hit.name}</span>
                        </span>
                        <span className="shrink-0 text-xs text-muted">{hit.kind}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="flex w-full min-w-0 gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
              {rail.map((symbol) => {
                const row = quotes[symbol];
                const active = symbol === focus;
                return (
                  <button
                    key={symbol}
                    type="button"
                    onClick={() => choose(symbol)}
                    className={`flex min-h-11 min-w-28 shrink-0 items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left lg:w-full ${
                      active
                        ? "border-primary bg-surface-2"
                        : "border-border bg-surface hover:bg-surface-2"
                    }`}
                  >
                    <span className="font-medium">{symbol}</span>
                    <span className={`text-xs tabular-nums ${row ? tone(row.change) : "text-muted"}`}>
                      {row ? signedPct(row.changePercent) : "—"}
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>

          <section className="min-w-0 rounded-2xl border border-border bg-surface p-4 sm:p-5">
            {quote ? (
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm text-muted">{quote.name}</p>
                  <h2 className="font-display text-4xl leading-none">{quote.symbol}</h2>
                </div>
                <button
                  type="button"
                  onClick={() => toggleWatch(focus)}
                  className="inline-flex h-11 items-center gap-2 rounded-xl border border-border px-3 text-sm text-fg hover:bg-surface-2"
                >
                  {watched ? <BookmarkCheck className="size-4 text-primary" /> : <Bookmark className="size-4" />}
                  {watched ? "Watching" : "Watch"}
                </button>
              </div>
            ) : (
              <div>
                <h2 className="font-display text-4xl leading-none">{focus}</h2>
                <p className="mt-2 text-sm text-muted">
                  {loadingQuote ? "Pulling the latest print…" : quoteError}
                </p>
              </div>
            )}

            {quote && (
              <>
                <p className="mt-4 font-display text-5xl tabular-nums leading-none">
                  {money(quote.price)}
                </p>
                <p className={`mt-2 text-sm tabular-nums ${tone(quote.change)}`}>
                  {signedMoney(quote.change)} · {signedPct(quote.changePercent)}
                </p>
                <DayRange low={quote.low} high={quote.high} price={quote.price} />
                <dl className="mt-4 grid grid-cols-3 gap-3 text-sm">
                  <Stat label="Open" value={quote.open == null ? "—" : money(quote.open)} />
                  <Stat
                    label="Prev close"
                    value={quote.previousClose == null ? "—" : money(quote.previousClose)}
                  />
                  <Stat label="Volume" value={quote.volume == null ? "—" : compact(quote.volume)} />
                </dl>
              </>
            )}

            <div className="mt-5 flex gap-2">
              {RANGES.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setRange(item.key)}
                  className={`h-9 rounded-lg px-3 text-sm ${
                    range === item.key ? "bg-primary text-primary-fg" : "text-muted hover:bg-surface-2"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <div className="mt-3 h-56 w-full">
              {bars.length > 1 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={bars} margin={{ top: 8, right: 0, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="tradexa-fill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={stroke} stopOpacity={0.32} />
                        <stop offset="100%" stopColor={stroke} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <XAxis dataKey="label" hide />
                    <YAxis hide domain={["auto", "auto"]} />
                    <Tooltip
                      formatter={(value) => [money(Number(value)), "Close"]}
                      labelFormatter={(label) => String(label)}
                      contentStyle={{
                        background: "var(--color-surface-2)",
                        border: "1px solid var(--color-border)",
                        borderRadius: "0.75rem",
                        color: "var(--color-fg)",
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="close"
                      stroke={stroke}
                      fill="url(#tradexa-fill)"
                      strokeWidth={2}
                      dot={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="grid h-full place-items-center rounded-xl bg-surface-2 text-sm text-muted">
                  {chartError ?? "Chart loading…"}
                </div>
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-surface p-4">
            <h2 className="font-display text-2xl">Order ticket</h2>
            <p className="mt-1 text-sm text-muted">
              {selectedClient
                ? `Booking for ${selectedClient.name}. Market fills at the last print. Limits rest until the price crosses.`
                : "Choose a client. Market fills at the last print. Limits rest until the price crosses."}
            </p>
            {selectedClient?.status === "restricted" && (
              <p className="mt-2 text-sm text-down">
                This account is restricted. Working orders can still be cancelled.
              </p>
            )}
            <div className="mt-4 grid grid-cols-2 gap-2">
              {(["buy", "sell"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => {
                    setSide(option);
                    setTicketError(null);
                  }}
                  className={`h-11 rounded-xl text-sm font-medium capitalize ${
                    side === option
                      ? option === "buy"
                        ? "bg-up text-bg"
                        : "bg-down text-bg"
                      : "bg-surface-2 text-fg"
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {(["market", "limit"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => {
                    setOrderType(option);
                    setTicketError(null);
                    if (option === "limit") {
                      setLimitPx((prev) => prev || (quote ? quote.price.toFixed(2) : ""));
                    }
                  }}
                  className={`h-11 rounded-xl text-sm capitalize ${
                    orderType === option ? "bg-primary text-primary-fg" : "bg-surface-2 text-fg"
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
            <label className="mt-4 block text-xs text-muted" htmlFor="qty">
              Shares
            </label>
            <input
              id="qty"
              inputMode="decimal"
              value={qty}
              onChange={(event) => setQty(event.target.value)}
              className="mt-1 h-11 w-full rounded-xl border border-border bg-surface-2 px-3 tabular-nums outline-none focus:border-primary"
            />
            <div className="mt-2 flex gap-2">
              {LOTS.map((lot) => (
                <button
                  key={lot}
                  type="button"
                  onClick={() => setQty(String(lot))}
                  className="h-9 flex-1 rounded-lg bg-surface-2 text-sm tabular-nums hover:text-primary"
                >
                  {lot}
                </button>
              ))}
            </div>
            {orderType === "limit" && (
              <>
                <label className="mt-4 block text-xs text-muted" htmlFor="limit">
                  Limit price
                </label>
                <input
                  id="limit"
                  inputMode="decimal"
                  value={limitPx}
                  onChange={(event) => setLimitPx(event.target.value)}
                  className="mt-1 h-11 w-full rounded-xl border border-border bg-surface-2 px-3 tabular-nums outline-none focus:border-primary"
                />
              </>
            )}
            <p className="mt-4 flex items-baseline justify-between text-sm">
              <span className="text-muted">{orderType === "limit" ? "Limit notional" : "Estimated"}</span>
              <span className="font-medium tabular-nums">{notional ? money(notional) : "—"}</span>
            </p>
            <p className="mt-1 text-xs text-muted">
              {held ? `Holds ${sharesText(held.shares)} ${focus}` : `No ${focus} position`}
              {book ? ` · ${money(book.freeCash)} buying power` : ""}
            </p>
            {ticketError && <p className="mt-3 text-sm text-down">{ticketError}</p>}
            {flash && <p className="mt-3 text-sm text-up">{flash}</p>}
            <button
              type="button"
              onClick={() => void submit()}
              disabled={!quote || !(shares > 0) || sending || selectedClient?.status === "restricted"}
              className="mt-4 h-11 w-full rounded-xl bg-primary font-medium text-primary-fg disabled:opacity-40"
            >
              {sending ? "Sending…" : `${side === "buy" ? "Buy" : "Sell"} ${focus}`}
            </button>
          </section>
        </div>

        <section className="grid gap-4 lg:grid-cols-2">
          <div className="min-w-0 rounded-2xl border border-border bg-surface p-4">
            <h2 className="font-display text-2xl">Positions</h2>
            {selectedClient && <p className="text-xs text-muted">{selectedClient.name}</p>}
            {bookError && !book ? (
              <p className="mt-3 text-sm text-down">{bookError}</p>
            ) : !book ? (
              <p className="mt-3 text-sm text-muted">Loading the wallet…</p>
            ) : positions.length === 0 ? (
              <p className="mt-3 text-sm text-muted">
                {selectedClient ? `${selectedClient.name} is in cash.` : "Cash only."}
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-border">
                {positions.map((holding) => {
                  const last = quotes[holding.symbol]?.price;
                  const pnl = last == null ? null : holding.shares * (last - holding.avgPrice);
                  return (
                    <li key={holding.symbol} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
                      <button type="button" className="font-medium" onClick={() => choose(holding.symbol)}>
                        {holding.symbol}
                      </button>
                      <span className={`tabular-nums ${pnl == null ? "text-muted" : tone(pnl)}`}>
                        {pnl == null ? "—" : signedMoney(pnl)}
                      </span>
                      <p className="w-full text-xs text-muted tabular-nums">
                        {sharesText(holding.shares)} sh · avg {money(holding.avgPrice)}
                        {last == null ? "" : ` · last ${money(last)}`}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="min-w-0 rounded-2xl border border-border bg-surface p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 className="font-display text-2xl">Client orders</h2>
              <div className="flex gap-1">
                {(
                  [
                    ["all", "All"],
                    ["working", "Working"],
                    ["client", "This client"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setBlotter(key)}
                    className={`h-9 rounded-lg px-2.5 text-xs ${
                      blotter === key ? "bg-primary text-primary-fg" : "text-muted hover:bg-surface-2"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {!book ? (
              <p className="mt-3 text-sm text-muted">Loading orders…</p>
            ) : visibleOrders.length === 0 ? (
              <p className="mt-3 text-sm text-muted">No client orders in this view.</p>
            ) : (
              <ul className="mt-3 max-h-80 divide-y divide-border overflow-auto">
                {visibleOrders.map((order) => (
                  <li key={order.id} className="flex items-start justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="text-sm">
                        <span className={order.side === "buy" ? "text-up" : "text-down"}>
                          {order.side === "buy" ? "Buy" : "Sell"}
                        </span>{" "}
                        <span className="tabular-nums">{sharesText(order.qty)}</span> {order.symbol}
                        <span className="text-muted">
                          {" "}
                          · {order.orderType === "limit" ? `Limit ${order.limitPrice == null ? "—" : money(order.limitPrice)}` : "Market"}
                        </span>
                      </p>
                      <p className={`mt-0.5 text-xs ${statusTone(order.status)}`}>
                        {order.clientCode} · {order.clientName} · {statusLabel(order.status)}
                        {order.avgFill != null ? ` · ${money(order.avgFill)}` : ""}
                        {order.reason && order.status !== "filled" ? ` · ${order.reason}` : ""}
                        <span className="text-muted"> · {clock(order.createdAt)}</span>
                      </p>
                    </div>
                    {order.status === "working" && (
                      <button
                        type="button"
                        onClick={() => void cancel(order.id)}
                        disabled={cancelling === order.id}
                        className="h-11 shrink-0 rounded-lg border border-border px-3 text-sm text-muted hover:text-fg disabled:opacity-40"
                      >
                        {cancelling === order.id ? "…" : "Cancel"}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {staff && selectedClient && (
          <section className="rounded-2xl border border-border bg-surface p-4">
            <h2 className="font-display text-2xl">Care notes</h2>
            <p className="text-sm text-muted">On {selectedClient.name}. Clients do not see these.</p>
            <form onSubmit={(event) => void saveNote(event)} className="mt-3 flex gap-2">
              <label className="sr-only" htmlFor="note-body">
                Note
              </label>
              <input
                id="note-body"
                value={noteBody}
                onChange={(event) => setNoteBody(event.target.value)}
                placeholder="Called the client, confirmed the cancel…"
                className="h-11 min-w-0 flex-1 rounded-xl border border-border bg-surface-2 px-3 outline-none placeholder:text-muted focus:border-primary"
              />
              <button
                type="submit"
                disabled={noting || noteBody.trim().length < 2}
                className="h-11 shrink-0 rounded-xl bg-primary px-3 text-sm font-medium text-primary-fg disabled:opacity-40"
              >
                {noting ? "Saving…" : "Add note"}
              </button>
            </form>
            {notes.length === 0 ? (
              <p className="mt-3 text-sm text-muted">No notes on this client yet.</p>
            ) : (
              <ul className="mt-3 divide-y divide-border">
                {notes.map((note) => (
                  <li key={note.id} className="py-3">
                    <p className="text-sm">{note.body}</p>
                    <p className="mt-0.5 text-xs text-muted">
                      {note.authorName} · {clock(note.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {admin && (
          <section className="rounded-2xl border border-border bg-surface p-4">
            <h2 className="font-display text-2xl">Staff</h2>
            <p className="text-sm text-muted">
              Promote a signed-in person to customer care or admin. Client keeps their own wallet.
            </p>
            {people.length === 0 ? (
              <p className="mt-3 text-sm text-muted">No signed-in people yet.</p>
            ) : (
              <ul className="mt-3 divide-y divide-border">
                {people.map((person) => (
                  <li key={person.userId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="font-medium">{person.name}</p>
                      <p className="text-xs text-muted">{person.email || "No email"}</p>
                    </div>
                    <label className="sr-only" htmlFor={`role-${person.userId}`}>
                      Role for {person.name}
                    </label>
                    <select
                      id={`role-${person.userId}`}
                      value={person.role}
                      disabled={roleBusy === person.userId}
                      onChange={(event) => void changeRole(person.userId, event.target.value as Person["role"])}
                      className="h-11 rounded-xl border border-border bg-surface-2 px-3 text-sm"
                    >
                      <option value="technician">TwinkleTechnician</option>
                      <option value="admin">Admin</option>
                      <option value="support">Customer care</option>
                      <option value="client">Client</option>
                    </select>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <p className="text-xs text-muted">
          Delayed public prices. Each order is stored on the server against a client account and filled against the last print — nothing is routed to an exchange, and nothing here is advice.
        </p>
      </div>
    </main>
  );

  if (role === "admin" || role === "technician") {
    return (
      <AdminShell accountMenu={false} role={role}>
        {desk}
      </AdminShell>
    );
  }
  return desk;
}

function statusLabel(status: string) {
  if (status === "working") return "Working";
  if (status === "filled") return "Filled";
  if (status === "cancelled") return "Cancelled";
  return "Rejected";
}

function statusTone(status: string) {
  if (status === "working") return "text-primary";
  if (status === "filled") return "text-up";
  if (status === "rejected") return "text-down";
  return "text-muted";
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

function DayRange({
  low,
  high,
  price,
}: {
  low: number | null;
  high: number | null;
  price: number;
}) {
  if (low == null || high == null || high <= low) return null;
  const span = high - low;
  const pos = Math.min(100, Math.max(0, ((price - low) / span) * 100));
  return (
    <div className="mt-4">
      <div className="relative h-1.5 rounded-full bg-surface-2">
        <span
          className="absolute top-1/2 size-3 -translate-y-1/2 rounded-full bg-primary"
          style={{ left: `calc(${pos}% - 0.375rem)` }}
        />
      </div>
      <div className="mt-1 flex justify-between text-xs text-muted tabular-nums">
        <span>{money(low)}</span>
        <span>Day range</span>
        <span>{money(high)}</span>
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { LoginCard } from "@/components/login-card";
import { getQuotes } from "@/lib/market.functions";
import type { Quote } from "@/lib/market-types";
import { signOut } from "@/lib/auth/client";
import { useCurrentUserState } from "@/lib/auth/use-current-user";

const MARKETS: { title: string; blurb: string; symbols: { symbol: string; label: string }[] }[] = [
  {
    title: "Forex",
    blurb: "Major pairs, live mid prices.",
    symbols: [
      { symbol: "EURUSD=X", label: "EUR/USD" },
      { symbol: "GBPUSD=X", label: "GBP/USD" },
      { symbol: "USDJPY=X", label: "USD/JPY" },
      { symbol: "AUDUSD=X", label: "AUD/USD" },
    ],
  },
  {
    title: "Crypto",
    blurb: "Bitcoin and ether beside the FX book.",
    symbols: [
      { symbol: "BTC-USD", label: "BTC" },
      { symbol: "ETH-USD", label: "ETH" },
    ],
  },
  {
    title: "Indices",
    blurb: "US benchmarks for the session.",
    symbols: [
      { symbol: "^GSPC", label: "S&P 500" },
      { symbol: "^IXIC", label: "Nasdaq" },
    ],
  },
  {
    title: "Commodities",
    blurb: "Gold and crude on the same tape.",
    symbols: [
      { symbol: "GC=F", label: "Gold" },
      { symbol: "CL=F", label: "Crude" },
    ],
  },
];

const LABELS = Object.fromEntries(
  MARKETS.flatMap((market) => market.symbols.map((item) => [item.symbol, item.label])),
);

function money(value: number, symbol: string) {
  const digits = symbol.includes("JPY") || value >= 100 ? 2 : 4;
  return value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function signedPct(value: number) {
  const body = `${Math.abs(value).toFixed(2)}%`;
  if (value > 0.004) return `+${body}`;
  if (value < -0.004) return `−${body}`;
  return body;
}

export function HomePage() {
  const { user, isPending } = useCurrentUserState();
  const [panel, setPanel] = useState<null | "in" | "up">(null);
  const [quotes, setQuotes] = useState<Record<string, Quote>>({});
  const [quoteNote, setQuoteNote] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    let live = true;
    const symbols = MARKETS.flatMap((market) => market.symbols.map((item) => item.symbol));
    async function load() {
      try {
        const rows = await getQuotes({ data: { symbols } });
        if (!live) return;
        setQuotes(Object.fromEntries(rows.map((quote) => [quote.symbol, quote])));
        setQuoteNote(null);
      } catch {
        if (live) setQuoteNote("Live prices are unavailable right now.");
      }
    }
    void load();
    const timer = window.setInterval(() => void load(), 20_000);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, []);

  function openAuth(mode: "in" | "up") {
    setPanel(mode);
  }

  return (
    <div className="min-h-screen bg-black text-fg">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-black/90 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <a href="#markets" className="min-w-0">
            <img src="/logo.png" alt="Tradexa Global" className="h-11 w-auto max-w-[42vw] object-contain sm:h-16 sm:max-w-[320px]" />
          </a>
          <div className="relative flex shrink-0 items-center gap-2">
            {isPending ? (
              <span className="text-sm text-muted">…</span>
            ) : user ? (
              <>
                <Link
                  to="/desk"
                  className="inline-flex h-11 items-center rounded-xl bg-primary px-4 text-sm font-medium text-primary-fg"
                >
                  Open desk
                </Link>
                <button
                  type="button"
                  disabled={signingOut}
                  onClick={() => {
                    setSigningOut(true);
                    void signOut().catch(() => setSigningOut(false));
                  }}
                  className="hidden h-11 items-center rounded-xl border border-white/15 px-3 text-sm text-muted sm:inline-flex"
                >
                  {signingOut ? "Signing out…" : "Sign out"}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => openAuth("in")}
                  className="h-11 rounded-xl border border-white/15 px-3 text-sm"
                >
                  Log in
                </button>
                <button
                  type="button"
                  onClick={() => openAuth("up")}
                  className="h-11 rounded-xl bg-primary px-3 text-sm font-medium text-primary-fg sm:px-4"
                >
                  Sign up
                </button>
              </>
            )}
            {panel && !user && (
              <div className="absolute right-0 top-14 z-30 w-[min(22rem,calc(100vw-2rem))]">
                <LoginCard initialMode={panel} compact />
              </div>
            )}
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto grid w-full max-w-6xl gap-8 px-4 py-12 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
          <div>
            <p className="text-xs font-medium tracking-[0.2em] text-primary uppercase">Forex · Crypto · Indices · Commodities</p>
            <h1 className="mt-3 font-display text-5xl leading-[0.95] sm:text-6xl">Trade smarter. Grow bigger.</h1>
            <p className="mt-4 max-w-xl text-base text-muted">
              One account. A demo book to practice, a real book you can fund, and signals you can follow on either.
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              {["Forex", "Crypto", "Indices", "Commodities"].map((item) => (
                <span key={item} className="rounded-full border border-white/15 px-3 py-1 text-xs tracking-widest uppercase">
                  {item}
                </span>
              ))}
            </div>
          </div>
          <div className="rounded-3xl border border-white/10 bg-[#07111f] p-4">
            <img src="/logo.png" alt="" className="mx-auto h-auto w-full max-w-md object-contain" />
          </div>
        </section>

        <section id="markets" className="mx-auto w-full max-w-6xl px-4 pb-12 sm:px-6">
          <div className="mb-4 flex items-end justify-between gap-3">
            <h2 className="font-display text-3xl">Markets</h2>
            {quoteNote && <p className="text-sm text-muted">{quoteNote}</p>}
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {MARKETS.map((market) => (
              <article key={market.title} className="rounded-2xl border border-white/10 bg-[#0c1016] p-4">
                <h3 className="font-display text-2xl">{market.title}</h3>
                <p className="text-sm text-muted">{market.blurb}</p>
                <ul className="mt-3 divide-y divide-white/10">
                  {market.symbols.map((item) => {
                    const quote = quotes[item.symbol];
                    const up = (quote?.changePercent ?? 0) >= 0;
                    return (
                      <li key={item.symbol} className="flex items-center justify-between gap-3 py-3">
                        <span className="text-sm font-medium">{LABELS[item.symbol]}</span>
                        <span className="text-right">
                          <span className="block text-sm tabular-nums">{quote ? money(quote.price, item.symbol) : "—"}</span>
                          <span className={`text-xs tabular-nums ${quote ? (up ? "text-up" : "text-down") : "text-muted"}`}>
                            {quote ? signedPct(quote.changePercent) : "…"}
                          </span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </article>
            ))}
          </div>
        </section>

        <section className="mx-auto grid w-full max-w-6xl gap-3 px-4 pb-16 sm:grid-cols-3 sm:px-6">
          {[
            ["Demo book", "Start with virtual cash and trade FX, crypto, indices, and commodities without funding."],
            ["Real book", "Fund the real account, then use the same ticket. Demo stays separate."],
            ["Signals", "Follow a desk signal on the book you choose. Market orders use the ticket size."],
          ].map(([title, body]) => (
            <article key={title} className="rounded-2xl border border-white/10 p-4">
              <h3 className="font-display text-2xl">{title}</h3>
              <p className="mt-2 text-sm text-muted">{body}</p>
            </article>
          ))}
        </section>
      </main>
    </div>
  );
}

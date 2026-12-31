import { useEffect, useRef, useState } from "react";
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
      { symbol: "USDCHF=X", label: "USD/CHF" },
      { symbol: "USDCAD=X", label: "USD/CAD" },
      { symbol: "NZDUSD=X", label: "NZD/USD" },
      { symbol: "EURGBP=X", label: "EUR/GBP" },
      { symbol: "EURJPY=X", label: "EUR/JPY" },
      { symbol: "GBPJPY=X", label: "GBP/JPY" },
    ],
  },
  {
    title: "Crypto",
    blurb: "Bitcoin, ether, and the major coins.",
    symbols: [
      { symbol: "BTC-USD", label: "BTC" },
      { symbol: "ETH-USD", label: "ETH" },
      { symbol: "SOL-USD", label: "SOL" },
      { symbol: "XRP-USD", label: "XRP" },
      { symbol: "DOGE-USD", label: "DOGE" },
      { symbol: "ADA-USD", label: "ADA" },
      { symbol: "BNB-USD", label: "BNB" },
    ],
  },
  {
    title: "Indices",
    blurb: "US benchmarks for the session.",
    symbols: [
      { symbol: "^GSPC", label: "S&P 500" },
      { symbol: "^IXIC", label: "Nasdaq" },
      { symbol: "^DJI", label: "Dow" },
      { symbol: "^FTSE", label: "FTSE 100" },
      { symbol: "^GDAXI", label: "DAX" },
      { symbol: "^N225", label: "Nikkei" },
    ],
  },
  {
    title: "Commodities",
    blurb: "Gold and crude on the same tape.",
    symbols: [
      { symbol: "GC=F", label: "Gold" },
      { symbol: "SI=F", label: "Silver" },
      { symbol: "CL=F", label: "Crude" },
      { symbol: "BZ=F", label: "Brent" },
      { symbol: "NG=F", label: "Natural gas" },
      { symbol: "HG=F", label: "Copper" },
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

type TapeKind = "earned" | "opened" | "bought" | "sold";

const TAPE_NAMES = [
  "Ahmed", "Mia", "Noah", "Aria", "Lucas", "Amelia", "Mohammed", "Isabella", "Chris", "Aiden",
  "Sofia", "Hiro", "Elena", "Mateo", "Priya", "Omar", "Chloe", "Kenji", "Layla", "Diego",
  "Freya", "Yuki", "Carlos", "Hana", "Liam", "Aisha", "Jonas", "Mei", "Andre", "Fatima",
  "Sven", "Nadia", "Pablo", "Ines", "Ravi", "Leila", "Hugo", "Sakura", "Marco", "Zara",
  "Felix", "Amira", "Ivan", "Lucia", "Arjun", "Nora", "Thiago", "Aya", "Erik", "Camila",
];

const TAPE_PLACES = [
  "Germany", "France", "UK", "Spain", "Italy", "Netherlands", "Sweden", "Norway", "Poland", "Portugal",
  "Ireland", "Belgium", "Switzerland", "Austria", "Denmark", "Finland", "Greece", "Czechia", "Romania", "Hungary",
  "Japan", "South Korea", "China", "India", "Singapore", "Malaysia", "Thailand", "Indonesia", "Philippines", "Vietnam",
  "Pakistan", "Bangladesh", "UAE", "Saudi Arabia", "Qatar", "Turkey", "Israel", "Jordan", "Kazakhstan", "Sri Lanka",
  "USA", "Canada", "Mexico", "Brazil", "Argentina", "Chile", "Colombia", "Peru", "Uruguay", "Ecuador",
  "Kenya", "South Africa", "Egypt", "Morocco", "Tunisia", "Ethiopia", "Tanzania", "Uganda", "Rwanda", "Zambia",
  "Australia", "New Zealand", "Jamaica", "Trinidad", "Costa Rica", "Panama",
];

const TAPE_PAIRS = ["EUR/USD", "GBP/USD", "USD/JPY", "Gold", "Silver", "BTC", "ETH", "SOL", "Crude", "Nasdaq", "S&P 500", "DAX"];
const TAPE_KINDS: TapeKind[] = ["earned", "opened", "bought", "sold"];

const TOASTS: { name: string; place: string; kind: TapeKind; pair?: string; earned?: number }[] = Array.from(
  { length: 200 },
  (_, index) => {
    const kind = TAPE_KINDS[index % TAPE_KINDS.length];
    const name = TAPE_NAMES[index % TAPE_NAMES.length];
    const place = TAPE_PLACES[(index * 7) % TAPE_PLACES.length];
    if (kind === "earned") {
      return { name, place, kind, earned: 240 + ((index * 137) % 4800) };
    }
    return { name, place, kind, pair: TAPE_PAIRS[index % TAPE_PAIRS.length] };
  },
);

function tapeLine(toast: (typeof TOASTS)[number]) {
  if (toast.kind === "earned") {
    return `${toast.name} from ${toast.place} just earned $${(toast.earned ?? 0).toLocaleString("en-US")}`;
  }
  if (toast.kind === "opened") return `${toast.name} from ${toast.place} just opened ${toast.pair}`;
  if (toast.kind === "bought") return `${toast.name} from ${toast.place} just bought ${toast.pair}`;
  return `${toast.name} from ${toast.place} just sold ${toast.pair}`;
}

function TradeToasts() {
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const start = window.setTimeout(() => setOpen(true), 1200);
    const cycle = window.setInterval(() => {
      setIndex((current) => (current + 1) % TOASTS.length);
      setOpen(true);
    }, 34_500);
    return () => {
      window.clearTimeout(start);
      window.clearInterval(cycle);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const hide = window.setTimeout(() => setOpen(false), 4500);
    return () => window.clearTimeout(hide);
  }, [open, index]);

  const toast = TOASTS[index];
  if (!open) return null;

  return (
    <button
      type="button"
      onClick={() => setOpen(false)}
      className="fixed bottom-5 left-4 z-40 flex max-w-xs items-center gap-3 rounded-2xl border border-white/10 bg-black/95 px-3 py-2 text-left shadow-xl"
    >
      <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary/20 text-xs font-medium text-primary">
        {toast.kind === "earned" ? "$" : (toast.pair ?? "").slice(0, 3)}
      </span>
      <span>
        <span className="block text-[11px] tracking-widest text-muted uppercase">
          {toast.kind === "earned" ? "Earned" : toast.kind === "opened" ? "Opened" : toast.kind === "bought" ? "Bought" : "Sold"}
        </span>
        <span className="block text-sm">{tapeLine(toast)}</span>
      </span>
    </button>
  );
}

function LanguageSwitcher() {
  useEffect(() => {
    const w = window as Window & {
      google?: { translate: { TranslateElement: new (options: object, id: string) => void } };
      googleTranslateElementInit?: () => void;
    };
    w.googleTranslateElementInit = () => {
      const TranslateElement = w.google?.translate.TranslateElement;
      if (!TranslateElement || document.querySelector("#google_translate_element select, #google_translate_element .goog-te-gadget")) return;
      new TranslateElement(
        {
          pageLanguage: "en",
          includedLanguages: "en,es,fr,de,ar,zh-CN,pt,hi,ru,ja,ko",
          autoDisplay: false,
        },
        "google_translate_element",
      );
    };
    if (w.google?.translate) {
      w.googleTranslateElementInit();
      return;
    }
    if (document.getElementById("google-translate-script")) return;
    const script = document.createElement("script");
    script.id = "google-translate-script";
    script.src = "https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit";
    script.async = true;
    document.body.appendChild(script);
  }, []);

  return (
    <>
      <style>{`.goog-te-banner-frame,.skiptranslate{display:none!important}body{top:0!important}.goog-te-gadget{font-size:0!important;color:transparent!important}.goog-te-gadget .goog-te-combo{height:36px;border-radius:12px;border:1px solid rgba(255,255,255,.15);background:#000;color:#fff;padding:0 8px;font-size:13px}`}</style>
      <div id="google_translate_element" />
    </>
  );
}
function signedPct(value: number) {
  const body = `${Math.abs(value).toFixed(2)}%`;
  if (value > 0.004) return `+${body}`;
  if (value < -0.004) return `−${body}`;
  return body;
}

function TvEmbed({
  src,
  config,
  className,
}: {
  src: string;
  config: Record<string, unknown>;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const configKey = JSON.stringify(config);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled || !root.isConnected) return;
      const widget = document.createElement("div");
      widget.className = "tradingview-widget-container__widget h-full";
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.type = "text/javascript";
      script.text = configKey;
      root.replaceChildren(widget, script);
    }, 50);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      root.replaceChildren();
    };
  }, [src, configKey]);

  return <div ref={ref} className={className} />;
}

const TICKER = {
  symbols: [
    { proName: "FX:EURUSD", title: "EUR/USD" },
    { proName: "FX:GBPUSD", title: "GBP/USD" },
    { proName: "FX:USDJPY", title: "USD/JPY" },
    { proName: "BITSTAMP:BTCUSD", title: "BTC" },
    { proName: "BITSTAMP:ETHUSD", title: "ETH" },
    { proName: "TVC:GOLD", title: "Gold" },
    { proName: "TVC:USOIL", title: "Crude" },
    { proName: "FOREXCOM:SPXUSD", title: "S&P 500" },
    { proName: "FOREXCOM:NSXUSD", title: "Nasdaq" },
  ],
  showSymbolLogo: true,
  colorTheme: "dark",
  isTransparent: true,
  displayMode: "adaptive",
  locale: "en",
};

const CROSSES = {
  width: "100%",
  height: 400,
  currencies: ["EUR", "USD", "JPY", "GBP", "CHF", "AUD", "CAD", "NZD"],
  isTransparent: true,
  colorTheme: "dark",
  locale: "en",
};

const CHART = {
  autosize: true,
  symbol: "FX:EURUSD",
  interval: "D",
  timezone: "Etc/UTC",
  theme: "dark",
  style: "1",
  locale: "en",
  hide_top_toolbar: false,
  allow_symbol_change: true,
  calendar: false,
  support_host: "https://www.tradingview.com",
};

export function HomePage() {
  const { user, isPending } = useCurrentUserState();
  const [panel, setPanel] = useState<null | "in" | "up">(null);
  const [quotes, setQuotes] = useState<Record<string, Quote>>({});
  const [quoteNote, setQuoteNote] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [lightbox, setLightbox] = useState(false);
  const [walletOpen, setWalletOpen] = useState(false);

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

  useEffect(() => {
    if (!lightbox && !walletOpen) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setLightbox(false);
        setWalletOpen(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightbox, walletOpen]);

  function openAuth(mode: "in" | "up") {
    setPanel(mode);
  }

  return (
    <div className="min-h-screen bg-black text-fg">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-black/90 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <a href="#markets" className="flex min-w-0 items-center gap-2">
            <img src="/logo.png" alt="Tradexa Global" className="h-10 w-10 rounded-xl object-cover sm:h-12 sm:w-12" />
            <span className="hidden font-display text-lg leading-none sm:block">Tradexa Global</span>
          </a>
          <div className="relative flex shrink-0 items-center gap-2">
            <LanguageSwitcher />
            {isPending ? (
              <span className="text-sm text-muted">…</span>
            ) : user ? (
              <>
                <Link
                  to="/dashboard"
                  className="inline-flex h-11 items-center rounded-xl bg-primary px-4 text-sm font-medium text-primary-fg"
                >
                  Open account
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
                  Open an account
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
      <div className="border-b border-white/10 bg-black">
        <TvEmbed
          src="https://s3.tradingview.com/external-embedding/embed-widget-ticker-tape.js"
          config={TICKER}
          className="tradingview-widget-container h-14 overflow-hidden"
        />
      </div>

      <main>
        <section className="mx-auto grid w-full max-w-6xl gap-8 px-4 py-12 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
          <div>
            <p className="text-xs font-medium tracking-[0.2em] text-primary uppercase">Forex · Crypto · Indices · Commodities</p>
            <h1 className="mt-3 font-display text-5xl leading-[0.95] sm:text-6xl">Trade smarter. Grow bigger.</h1>
            <p className="mt-4 max-w-xl text-base text-muted">
              One account. A demo wallet to practice, a real wallet you can fund, and signals you can follow on either.
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setWalletOpen(true)}
                className="h-11 rounded-xl border border-white/15 px-4 text-sm"
              >
                How the wallets work
              </button>
              {["Forex", "Crypto", "Indices", "Commodities"].map((item) => (
                <span key={item} className="rounded-full border border-white/15 px-3 py-1 text-xs tracking-widest uppercase">
                  {item}
                </span>
              ))}
            </div>
          </div>
          <div className="rounded-3xl border border-white/10 bg-[#07111f] p-4">
            <button type="button" onClick={() => setLightbox(true)} className="block w-full" aria-label="Open logo">
              <img src="/logo.png" alt="Tradexa Global" className="mx-auto h-auto w-full max-w-md object-contain" />
            </button>
          </div>
        </section>

        <section className="mx-auto grid w-full max-w-6xl gap-4 px-4 pb-12 sm:px-6 lg:grid-cols-2">
          <div className="min-h-[420px] overflow-hidden rounded-2xl border border-white/10 bg-[#0c1016]">
            <TvEmbed
              src="https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js"
              config={CHART}
              className="tradingview-widget-container h-[420px]"
            />
          </div>
          <div className="min-h-[420px] overflow-hidden rounded-2xl border border-white/10 bg-[#0c1016]">
            <TvEmbed
              src="https://s3.tradingview.com/external-embedding/embed-widget-forex-cross-rates.js"
              config={CROSSES}
              className="tradingview-widget-container h-[420px]"
            />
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
            ["Demo wallet", "Start with virtual cash and trade FX, crypto, indices, and commodities without funding."],
            ["Real wallet", "Fund the real wallet, then use the same ticket. Demo stays separate."],
            ["Signals", "Follow a desk signal on the wallet you choose. Market orders use the ticket size."],
          ].map(([title, body]) => (
            <article key={title} className="rounded-2xl border border-white/10 p-4">
              <h3 className="font-display text-2xl">{title}</h3>
              <p className="mt-2 text-sm text-muted">{body}</p>
            </article>
          ))}
        </section>
        <section className="mx-auto w-full max-w-6xl px-4 pb-12 sm:px-6">
          <h2 className="font-display text-3xl">Why choose Tradexa Global</h2>
          <p className="mt-2 max-w-2xl text-sm text-muted">
            One account for both wallets. Practice on demo, fund a real wallet when you are ready, and follow the same signals on either.
          </p>
          <div className="mt-5 grid gap-3 md:grid-cols-2">
            {[
              ["One account, two wallets", "Demo and real sit side by side. Switch wallets without opening a second account."],
              ["Signal-based trading", "Follow a desk signal on the wallet you choose. Market orders use the ticket size you set."],
              ["FX and more", "Forex, crypto, indices, and commodities on the same tape, with live mid prices."],
              ["Built for the session", "A public market board, then a protected desk. Log in once and trade."],
            ].map(([title, body]) => (
              <article key={title} className="rounded-2xl border border-white/10 p-4">
                <h3 className="font-display text-2xl">{title}</h3>
                <p className="mt-2 text-sm text-muted">{body}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
          <h2 className="font-display text-3xl">User protection</h2>
          <p className="mt-2 max-w-2xl text-sm text-muted">
            Your account, your wallets. Demo cash never mixes with a funded balance, and access stays behind your login.
          </p>
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            {[
              ["Separate wallets", "Demo and real wallets are distinct. A demo ticket cannot spend a funded balance."],
              ["Account access", "Email and password sign-in, with Google as an option. Sessions stay on your account."],
              ["Negative balance stop", "A wallet cannot be driven below zero. Losses stop at the cash in that wallet."],
            ].map(([title, body]) => (
              <article key={title} className="rounded-2xl border border-white/10 bg-[#0c1016] p-4">
                <h3 className="font-display text-xl">{title}</h3>
                <p className="mt-2 text-sm text-muted">{body}</p>
              </article>
            ))}
          </div>
        </section>
      </main>
      <TradeToasts />
      {lightbox && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-4"
          onClick={() => setLightbox(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Logo"
        >
          <button
            type="button"
            onClick={() => setLightbox(false)}
            className="absolute top-4 right-4 h-11 rounded-xl border border-white/20 px-4 text-sm"
          >
            Close
          </button>
          <img
            src="/logo.png"
            alt="Tradexa Global"
            className="max-h-[80vh] max-w-full rounded-2xl object-contain"
            onClick={(event) => event.stopPropagation()}
          />
        </div>
      )}
      {walletOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" onClick={() => setWalletOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="wallet-title"
            className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0c1016] p-5"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="wallet-title" className="font-display text-3xl">
              Two wallets
            </h2>
            <p className="mt-3 text-sm text-muted">
              The demo wallet starts with virtual cash so you can practice. The real wallet stays empty until you fund it. Signals follow on whichever wallet you have selected.
            </p>
            <button
              type="button"
              onClick={() => setWalletOpen(false)}
              className="mt-5 h-11 rounded-xl bg-primary px-4 text-sm font-medium text-primary-fg"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

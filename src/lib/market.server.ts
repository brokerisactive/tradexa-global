import type { Bar, Quote, RangeKey, SearchHit } from "@/lib/market-types";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";

const quoteCache = new Map<string, { at: number; quote: Quote }>();
const historyCache = new Map<string, { at: number; bars: Bar[] }>();

const CATALOG: SearchHit[] = [
  { symbol: "AAPL", name: "Apple Inc.", kind: "Equity" },
  { symbol: "MSFT", name: "Microsoft Corporation", kind: "Equity" },
  { symbol: "NVDA", name: "NVIDIA Corporation", kind: "Equity" },
  { symbol: "TSLA", name: "Tesla, Inc.", kind: "Equity" },
  { symbol: "AMZN", name: "Amazon.com, Inc.", kind: "Equity" },
  { symbol: "GOOGL", name: "Alphabet Inc.", kind: "Equity" },
  { symbol: "META", name: "Meta Platforms, Inc.", kind: "Equity" },
  { symbol: "NFLX", name: "Netflix, Inc.", kind: "Equity" },
  { symbol: "AMD", name: "Advanced Micro Devices", kind: "Equity" },
  { symbol: "JPM", name: "JPMorgan Chase & Co.", kind: "Equity" },
  { symbol: "SPY", name: "SPDR S&P 500 ETF", kind: "ETF" },
  { symbol: "QQQ", name: "Invesco QQQ Trust", kind: "ETF" },
  { symbol: "BTC-USD", name: "Bitcoin USD", kind: "Crypto" },
  { symbol: "ETH-USD", name: "Ethereum USD", kind: "Crypto" },
  { symbol: "SOL-USD", name: "Solana USD", kind: "Crypto" },
];

function catalogMatch(q: string): SearchHit[] {
  const needle = q.trim().toLowerCase();
  if (!needle) return [];
  return CATALOG.filter(
    (item) =>
      item.symbol.toLowerCase().includes(needle) || item.name.toLowerCase().includes(needle),
  ).slice(0, 8);
}

async function yahoo(url: string): Promise<unknown> {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`Market data unavailable (${res.status})`);
  return res.json();
}

type ChartPayload = {
  chart?: {
    result?: Array<{
      meta?: {
        symbol?: string;
        longName?: string;
        shortName?: string;
        regularMarketPrice?: number;
        regularMarketChangePercent?: number;
        chartPreviousClose?: number;
        previousClose?: number;
        regularMarketVolume?: number;
        regularMarketDayHigh?: number;
        regularMarketDayLow?: number;
        regularMarketOpen?: number;
        currency?: string;
      };
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          close?: Array<number | null>;
          open?: Array<number | null>;
        }>;
      };
    }> | null;
    error?: { description?: string } | null;
  };
};

function quoteFromChart(symbol: string, data: ChartPayload): Quote {
  const result = data.chart?.result?.[0];
  const meta = result?.meta;
  const price = meta?.regularMarketPrice;
  if (!result || price == null) {
    throw new Error(data.chart?.error?.description || "Symbol not found");
  }
  const prev = meta?.chartPreviousClose ?? meta?.previousClose ?? price;
  const opens = result.indicators?.quote?.[0]?.open?.filter((n): n is number => n != null) ?? [];
  return {
    symbol: meta?.symbol ?? symbol,
    name: meta?.longName || meta?.shortName || symbol,
    price,
    change: price - prev,
    changePercent:
      meta?.regularMarketChangePercent ?? (prev ? ((price - prev) / prev) * 100 : 0),
    volume: meta?.regularMarketVolume ?? null,
    high: meta?.regularMarketDayHigh ?? null,
    low: meta?.regularMarketDayLow ?? null,
    open: meta?.regularMarketOpen ?? opens.at(-1) ?? null,
    previousClose: prev,
    currency: meta?.currency || "USD",
  };
}

export async function fetchQuote(symbol: string): Promise<Quote> {
  const hit = quoteCache.get(symbol);
  if (hit && Date.now() - hit.at < 12_000) return hit.quote;
  const data = (await yahoo(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=5d`,
  )) as ChartPayload;
  const quote = quoteFromChart(symbol, data);
  quoteCache.set(symbol, { at: Date.now(), quote });
  return quote;
}

export async function fetchQuotes(symbols: string[]): Promise<Quote[]> {
  const unique = [...new Set(symbols)].slice(0, 40);
  const settled = await Promise.allSettled(unique.map((symbol) => fetchQuote(symbol)));
  const quotes = settled.flatMap((item) => (item.status === "fulfilled" ? [item.value] : []));
  if (quotes.length === 0 && unique.length > 0) {
    const first = settled.find((item) => item.status === "rejected");
    throw first && first.status === "rejected"
      ? first.reason instanceof Error
        ? first.reason
        : new Error("Market data unavailable")
      : new Error("Market data unavailable");
  }
  return quotes;
}

export async function fetchHistory(symbol: string, range: RangeKey): Promise<Bar[]> {
  const key = `${symbol}:${range}`;
  const hit = historyCache.get(key);
  if (hit && Date.now() - hit.at < 60_000) return hit.bars;
  const data = (await yahoo(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=${range}`,
  )) as ChartPayload;
  const result = data.chart?.result?.[0];
  if (!result?.timestamp) {
    throw new Error(data.chart?.error?.description || "No history for that symbol");
  }
  const closes = result.indicators?.quote?.[0]?.close ?? [];
  const bars = result.timestamp.flatMap((t, i) => {
    const close = closes[i];
    if (close == null) return [];
    return [
      {
        t,
        label: new Date(t * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric" }),
        close,
      },
    ];
  });
  historyCache.set(key, { at: Date.now(), bars });
  return bars;
}

type SearchPayload = {
  quotes?: Array<{
    symbol?: string;
    shortname?: string;
    longname?: string;
    quoteType?: string;
    typeDisp?: string;
  }>;
};

export async function fetchSearch(q: string): Promise<SearchHit[]> {
  const local = catalogMatch(q);
  try {
    const data = (await yahoo(
      `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=8&newsCount=0`,
    )) as SearchPayload;
    const remote = (data.quotes ?? [])
      .filter((item) => item.symbol && ["EQUITY", "ETF", "CRYPTOCURRENCY", "INDEX"].includes(item.quoteType ?? ""))
      .slice(0, 8)
      .map((item) => ({
        symbol: item.symbol as string,
        name: item.longname || item.shortname || (item.symbol as string),
        kind: item.typeDisp || item.quoteType || "Quote",
      }));
    if (remote.length === 0) return local;
    const seen = new Set<string>();
    return [...remote, ...local].filter((item) => {
      if (seen.has(item.symbol)) return false;
      seen.add(item.symbol);
      return true;
    }).slice(0, 8);
  } catch {
    return local;
  }
}

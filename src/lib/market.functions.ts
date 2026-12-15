import { createServerFn } from "@tanstack/react-start";
import { fetchHistory, fetchQuotes, fetchSearch } from "@/lib/market.server";
import type { RangeKey } from "@/lib/market-types";

const SYMBOL = /^[A-Z0-9.^][A-Z0-9.\-=^]{0,15}$/;

function cleanSymbol(value: unknown): string {
  const symbol = String(value ?? "")
    .trim()
    .toUpperCase();
  if (!SYMBOL.test(symbol)) throw new Error("Enter a valid ticker");
  return symbol;
}

const RANGES = new Set<RangeKey>(["5d", "1mo", "6mo", "1y"]);

export const getQuotes = createServerFn({ method: "GET" })
  .validator((data: { symbols: string[] }) => {
    const symbols = (Array.isArray(data?.symbols) ? data.symbols : [])
      .map((item) => cleanSymbol(item))
      .slice(0, 40);
    if (symbols.length === 0) throw new Error("No symbols");
    return { symbols };
  })
  .handler(async ({ data }) => fetchQuotes(data.symbols));

export const getHistory = createServerFn({ method: "GET" })
  .validator((data: { symbol: string; range: RangeKey }) => {
    const symbol = cleanSymbol(data?.symbol);
    const range = RANGES.has(data?.range) ? data.range : "1mo";
    return { symbol, range };
  })
  .handler(async ({ data }) => fetchHistory(data.symbol, data.range));

export const searchSymbols = createServerFn({ method: "GET" })
  .validator((data: { q: string }) => {
    const q = String(data?.q ?? "").trim().slice(0, 40);
    if (q.length < 1) return { q: "" };
    return { q };
  })
  .handler(async ({ data }) => {
    if (!data.q) return [];
    return fetchSearch(data.q);
  });

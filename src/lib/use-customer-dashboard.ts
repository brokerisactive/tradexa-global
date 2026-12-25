import { useCallback, useEffect, useState } from "react";
import { getCustomerDashboard } from "@/lib/dashboard.functions";
import type { CustomerDashboard } from "@/lib/dashboard.types";
import { getQuotes } from "@/lib/market.functions";
import type { Quote } from "@/lib/market-types";

function messageOf(error: unknown) {
  if (error instanceof Error && error.message) return error.message;
  return "The dashboard is unavailable right now.";
}

export function useCustomerDashboard() {
  const [data, setData] = useState<CustomerDashboard | null>(null);
  const [quotes, setQuotes] = useState<Record<string, Quote>>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    try {
      const next = await getCustomerDashboard();
      setData(next);
      setError(null);
      const symbols = [...new Set(next.positions.map((holding) => holding.symbol))];
      if (symbols.length > 0) {
        try {
          const rows = await getQuotes({ data: { symbols } });
          setQuotes(Object.fromEntries(rows.map((quote) => [quote.symbol, quote])));
        } catch {
          /* keep the last marks; equity falls back to average price */
        }
      } else {
        setQuotes({});
      }
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
    const timer = window.setInterval(() => void reload(), 12_000);
    return () => window.clearInterval(timer);
  }, [reload]);

  return { data, quotes, error, loading, reload };
}

export function money(value: number) {
  return value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function signedMoney(value: number) {
  const body = money(Math.abs(value));
  if (value > 0.004) return `+${body}`;
  if (value < -0.004) return `−${body}`;
  return body;
}

export function tone(value: number) {
  if (value > 0.004) return "text-up";
  if (value < -0.004) return "text-down";
  return "text-muted";
}

export function when(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

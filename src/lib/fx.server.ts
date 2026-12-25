import { getSql } from "@/lib/db";

const FALLBACK_USD: Record<string, number> = {
  USD: 1,
  EUR: 0.92,
  GBP: 0.79,
  NGN: 1550,
  KES: 129,
  ZAR: 18.2,
  INR: 83.5,
  GHS: 15.4,
  CAD: 1.36,
  AUD: 1.52,
  JPY: 149,
  AED: 3.67,
  SAR: 3.75,
  BRL: 5.1,
  MXN: 17.2,
};

const CACHE_MS = 10 * 60 * 1000;

function pairKey(from: string, to: string) {
  return `${from.toUpperCase()}_${to.toUpperCase()}`;
}

function fallbackRate(from: string, to: string) {
  const src = FALLBACK_USD[from.toUpperCase()];
  const dst = FALLBACK_USD[to.toUpperCase()];
  if (!src || !dst) throw new Error(`No FX rate available for ${from}/${to}.`);
  return dst / src;
}

async function readCache(pair: string) {
  const sql = await getSql();
  const rows = await sql<{ rate: number | string; fetched_at: Date | string }>`
    select rate, fetched_at from fx_rate_cache where pair = ${pair}
  `;
  const row = rows[0];
  if (!row) return null;
  const at = row.fetched_at instanceof Date ? row.fetched_at.getTime() : Date.parse(String(row.fetched_at));
  if (!Number.isFinite(at) || Date.now() - at > CACHE_MS) return null;
  const rate = Number(row.rate);
  return Number.isFinite(rate) && rate > 0 ? rate : null;
}

async function writeCache(pair: string, rate: number) {
  const sql = await getSql();
  await sql.query(
    `
    insert into fx_rate_cache (pair, rate, fetched_at)
    values ($1, $2, now())
    on conflict (pair) do update set rate = excluded.rate, fetched_at = now()
    `,
    [pair, rate],
  );
}

async function fetchLiveUsdRates(): Promise<Record<string, number> | null> {
  try {
    const res = await fetch("https://api.frankfurter.app/latest?from=USD", {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { rates?: Record<string, number> };
    if (!body.rates) return null;
    return { USD: 1, ...body.rates };
  } catch {
    return null;
  }
}

export async function getFxRate(from: string, to: string): Promise<{ rate: number; source: "live" | "cache" | "fallback" }> {
  const src = from.toUpperCase();
  const dst = to.toUpperCase();
  if (src === dst) return { rate: 1, source: "live" };
  const pair = pairKey(src, dst);
  const cached = await readCache(pair);
  if (cached) return { rate: cached, source: "cache" };

  const live = await fetchLiveUsdRates();
  if (live?.[src] && live?.[dst]) {
    const rate = live[dst] / live[src];
    await writeCache(pair, rate);
    return { rate, source: "live" };
  }

  return { rate: fallbackRate(src, dst), source: "fallback" };
}

export type Quote = {
  symbol: string;
  name: string;
  price: number;
  change: number;
  changePercent: number;
  volume: number | null;
  high: number | null;
  low: number | null;
  open: number | null;
  previousClose: number | null;
  currency: string;
};

export type Bar = {
  t: number;
  label: string;
  close: number;
};

export type SearchHit = {
  symbol: string;
  name: string;
  kind: string;
};

export type RangeKey = "5d" | "1mo" | "6mo" | "1y";

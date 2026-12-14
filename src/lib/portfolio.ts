import { create } from "zustand";
import { persist } from "zustand/middleware";

export const DEFAULT_WATCH = [
  "AAPL",
  "MSFT",
  "NVDA",
  "TSLA",
  "AMZN",
  "GOOGL",
  "META",
  "SPY",
  "BTC-USD",
  "ETH-USD",
];

type DeskUi = {
  watchlist: string[];
  selected: string;
  select: (symbol: string) => void;
  toggleWatch: (symbol: string) => void;
};

export const usePortfolio = create<DeskUi>()(
  persist(
    (set, get) => ({
      watchlist: DEFAULT_WATCH,
      selected: "AAPL",
      select: (symbol) => set({ selected: symbol.toUpperCase() }),
      toggleWatch: (symbol) => {
        const next = symbol.toUpperCase();
        const list = get().watchlist;
        set({
          watchlist: list.includes(next)
            ? list.filter((item) => item !== next)
            : [next, ...list].slice(0, 20),
        });
      },
    }),
    { name: "tradexa-desk", skipHydration: true },
  ),
);

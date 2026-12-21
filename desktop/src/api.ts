// Thin client for the local core REST API. Nothing leaves the machine.
const BASE =
  (import.meta as any).env?.VITE_CORE_URL ?? "http://127.0.0.1:8787";

export interface Summary {
  invested: number;
  market_value: number;
  pnl: number;
  pnl_pct: number;
  xirr_overall: number | null;
  num_holdings: number;
  disclaimer: string;
}

export interface Holding {
  symbol: string;
  exchange: string;
  quantity: number;
  avg_cost: number;
  last_price: number | null;
  invested: number;
  market_value: number | null;
}

export interface Mover {
  symbol: string;
  exchange: string;
  open: number;
  close: number;
  volume: number | null;
  change_pct: number;
}

export interface Movers {
  date: string | null;
  basis: string;
  gainers: Mover[];
  losers: Mover[];
}

export interface SearchHit {
  symbol: string;
  exchange: string;
  date: string;
  close: number;
}

export interface NewsItem {
  id: number;
  title: string;
  url: string;
  published_at: string | null;
  summary: string | null;
  source: string;
}

export interface XrayFlag { level: "warn" | "info"; text: string; basis: string; }

export interface Xray {
  score: number;
  grade: string;
  concentration: {
    hhi_stock: number;
    hhi_sector: number;
    effective_stocks: number;
    effective_sectors: number;
    num_stocks: number;
    num_sectors: number;
    top_holding: { name: string; weight: number };
    top_sector: { name: string; weight: number };
  };
  flags: XrayFlag[];
  benchmark: {
    single_stock_cap: number;
    single_sector_cap: number;
    min_effective_stocks: number;
    basis: string;
  };
  disclaimer: string;
}

export interface TickerContext {
  symbol: string;
  what_this_is: string;
  fit: string;
  held: boolean;
  price: { date: string; close: number; open: number | null } | null;
  news: NewsItem[];
  learn: { slug: string; title: string }[];
  disclaimer: string;
}

async function get<T>(path: string): Promise<T> {
  const r = await fetch(`${BASE}${path}`);
  if (!r.ok) throw new Error(`${path} -> ${r.status}`);
  return r.json() as Promise<T>;
}

export const api = {
  health: () => get<{ status: string }>("/health"),
  sync: async () => {
    const r = await fetch(`${BASE}/sync`, { method: "POST" });
    return r.json();
  },
  summary: () => get<Summary>("/portfolio/summary"),
  holdings: () => get<Holding[]>("/holdings"),
  allocation: (dim: string) =>
    get<{ dimension: string; allocation: Record<string, number> }>(
      `/portfolio/allocation?dimension=${dim}`
    ),
  movers: (limit = 8) => get<Movers>(`/markets/movers?limit=${limit}`),
  searchTickers: (q: string, limit = 15) =>
    get<SearchHit[]>(`/tickers/search?q=${encodeURIComponent(q)}&limit=${limit}`),
  news: (limit = 25) => get<NewsItem[]>(`/news?limit=${limit}`),
  tickerContext: (symbol: string) =>
    get<TickerContext>(`/ticker/${encodeURIComponent(symbol)}/context`),
  xray: () => get<Xray>("/portfolio/xray"),
};

export function fmtINR(n: number | null | undefined): string {
  if (n == null) return "—";
  return "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 0 });
}

export function fmtPct(n: number | null | undefined): string {
  if (n == null) return "—";
  return (n * 100).toFixed(1) + "%";
}

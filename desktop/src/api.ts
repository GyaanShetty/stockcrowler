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
};

export function fmtINR(n: number | null | undefined): string {
  if (n == null) return "—";
  return "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 0 });
}

export function fmtPct(n: number | null | undefined): string {
  if (n == null) return "—";
  return (n * 100).toFixed(1) + "%";
}

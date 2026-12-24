// Typed client for the local Stock Crowler core (127.0.0.1:8787).

const BASE =
  (import.meta as any).env?.VITE_API_BASE?.replace(/\/$/, "") ||
  "http://127.0.0.1:8787";

export interface Field {
  id: string;
  label: string;
  type: "number" | "select" | "textarea";
  options?: { value: string; label: string }[];
  min?: number;
  max?: number;
  optional?: boolean;
  placeholder?: string;
}

export interface Goal {
  lump_sum: number;
  monthly: number;
  horizon_years: number;
  goal: string;
  risk: string;
  age?: number | null;
  emergency_fund_months?: number;
  constraints?: string[];
  existing_note?: string | null;
}

export interface Leg {
  bucket: string;
  label: string;
  target_pct: number;
  lump_amount: number;
  monthly_amount: number;
  assumed_return_pct: number;
  instrument: { symbol: string; name: string; kind: string; why: string } | null;
  evidence?: { close: number; as_of: string; volume: number; source: string };
  approx_units_lump?: number;
  note?: string;
}

export interface Satellite {
  symbol: string;
  close: number;
  as_of: string;
  score: number;
  reasons: string[];
}

export interface Plan {
  goal: Goal;
  as_of: string | null;
  scan: { universe_size: number; news_headlines: number; nav_rows: number; as_of: string | null };
  allocation: Record<string, number>;
  legs: Leg[];
  satellites: Satellite[];
  projection: {
    horizon_years: number;
    total_invested: number;
    expected_return_pct: number;
    assumed_volatility_pct: number;
    corpus_range: { low: number; expected: number; high: number };
    basis: string;
  };
  buffer_warning: string | null;
  disclaimer: string;
  narrative?: { text: string; model: string; source: string };
}

export interface ScanStatus {
  as_of: string | null;
  universe_size: number;
  news_headlines: number;
  nav_rows: number;
  ready: boolean;
}

async function j<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { "content-type": "application/json" },
    ...init,
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.json() as Promise<T>;
}

export const api = {
  health: () => j<{ status: string }>("/health"),
  scanStatus: () => j<ScanStatus>("/scan/status"),
  scanRefresh: () => j<{ results: Record<string, any> }>("/scan/refresh", { method: "POST" }),
  questions: () => j<{ fields: Field[] }>("/advisor/questions"),
  plan: (goal: Goal) =>
    j<Plan>("/advisor/plan", { method: "POST", body: JSON.stringify(goal) }),
};

// Format INR compactly: 1,20,00,000 -> "₹1.20 cr".
export function rupees(x: number | null | undefined): string {
  if (!x) return "₹0";
  const n = Number(x);
  if (n >= 1e7) return `₹${(n / 1e7).toFixed(2)} cr`;
  if (n >= 1e5) return `₹${(n / 1e5).toFixed(2)} L`;
  return `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}

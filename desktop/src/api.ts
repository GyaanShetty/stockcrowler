// Thin client for the local core REST API. Nothing leaves the machine.
const BASE =
  (import.meta as any).env?.VITE_CORE_URL ?? "http://127.0.0.1:8787";

async function post<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`${path} -> ${r.status}`);
  return r.json() as Promise<T>;
}

export interface Mover {
  symbol: string;
  change_pct: number;
}

export interface MarketSnapshot {
  date: string | null;
  basis: string;
  gainers: Mover[];
  losers: Mover[];
}

export interface Source {
  n: number;
  title: string;
  url: string;
  source: string;
  published_at: string | null;
}

export interface Framework {
  equity: number;
  debt: number;
  gold: number;
  equity_sector_cap: number;
  label: string;
  basis: string;
}

export interface DigestRequest {
  goal_text: string;
  horizon: string;        // short | medium | long
  risk: string;           // low | medium | high
  monthly_amount: number | null;
  constraints: string;
}

export interface Digest {
  plan: DigestRequest;
  profile: string;
  framework: Framework;
  market_snapshot: MarketSnapshot;
  sources: Source[];
  digest_md: string;
  mode: "llm" | "template";
  model: string | null;
  fallback_reason?: string;
  disclaimer: string;
}

export const api = {
  digest: (req: DigestRequest) => post<Digest>("/digest", req),
};

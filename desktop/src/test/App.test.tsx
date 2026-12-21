import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { App } from "../App";

// Stub the global fetch so the component renders without a live core.
beforeEach(() => {
  const routes: Record<string, any> = {
    "/sync": { holdings: 1, transactions: 1 },
    "/portfolio/summary": {
      invested: 100000, market_value: 150000, pnl: 50000, pnl_pct: 50,
      xirr_overall: 0.25, num_holdings: 1,
      disclaimer: "Educational and decision-support tool, not SEBI-registered investment advice.",
    },
    "/holdings": [
      { symbol: "INFY", exchange: "NSE", quantity: 10, avg_cost: 10000,
        last_price: 15000, invested: 100000, market_value: 150000 },
    ],
    "/portfolio/allocation?dimension=sector": {
      dimension: "sector", allocation: { IT: 100 },
    },
  };
  vi.stubGlobal("fetch", vi.fn((url: string, opts?: any) => {
    const path = url.replace(/^https?:\/\/[^/]+/, "");
    const body = opts?.method === "POST" ? routes["/sync"] : routes[path];
    return Promise.resolve({ ok: true, json: () => Promise.resolve(body) });
  }));
});

describe("App", () => {
  it("renders portfolio value and the SEBI disclaimer", async () => {
    render(<App />);
    await waitFor(() => expect(screen.getByText("INFY")).toBeInTheDocument());
    expect(screen.getByText(/not SEBI-registered/i)).toBeInTheDocument();
    // Appears in both the summary card and the holdings row.
    expect(screen.getAllByText("₹1,50,000").length).toBeGreaterThanOrEqual(1);
  });
});

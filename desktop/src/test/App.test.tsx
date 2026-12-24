import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { App } from "../App";

const QUESTIONS = {
  fields: [
    { id: "lump_sum", label: "Lump sum you can invest now (₹)", type: "number" },
    { id: "monthly", label: "How much can you invest every month (₹)", type: "number" },
    { id: "horizon_years", label: "For how many years? (your time horizon)", type: "number" },
    { id: "risk", label: "Risk", type: "select", options: [
      { value: "moderate", label: "Moderate" }, { value: "aggressive", label: "Aggressive" },
    ] },
  ],
};

const STATUS = { as_of: "2026-12-23", universe_size: 2981, news_headlines: 120, nav_rows: 14555, ready: true };

const PLAN = {
  goal: { horizon_years: 15, risk: "moderate", monthly: 25000, lump_sum: 0 },
  as_of: "2026-12-23",
  scan: { universe_size: 2981, news_headlines: 120, nav_rows: 14555, as_of: "2026-12-23" },
  allocation: { equity_large: 40, debt: 40, gold: 20 },
  legs: [
    { bucket: "equity_large", label: "Large-cap equity", target_pct: 40, lump_amount: 0,
      monthly_amount: 10000, assumed_return_pct: 11,
      instrument: { symbol: "NIFTYBEES", name: "Nippon Nifty 50 ETF", kind: "etf", why: "Tracks the Nifty 50." },
      evidence: { close: 290.38, as_of: "2026-12-23", volume: 1, source: "nse" } },
  ],
  satellites: [{ symbol: "HDFCBANK", close: 865, as_of: "2026-12-23", score: 40, reasons: ["Most traded"] }],
  projection: { horizon_years: 15, total_invested: 4500000, expected_return_pct: 10.7,
    assumed_volatility_pct: 12, corpus_range: { low: 5000000, expected: 12000000, high: 27000000 },
    basis: "Illustrative only, not guaranteed." },
  buffer_warning: null,
  disclaimer: "Educational tool, not investment advice. Not from a SEBI-registered adviser.",
  narrative: { text: "Over your 15-year horizon this plan tilts to equity.", model: "template", source: "template" },
};

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn((url: string) => {
    const path = url.replace(/^https?:\/\/[^/]+/, "");
    let body: any = {};
    if (path.startsWith("/advisor/questions")) body = QUESTIONS;
    else if (path.startsWith("/scan/status")) body = STATUS;
    else if (path.startsWith("/advisor/plan")) body = PLAN;
    return Promise.resolve({ ok: true, statusText: "OK", json: () => Promise.resolve(body) });
  }));
});

describe("App single flow", () => {
  it("shows the intake form and the scan banner", async () => {
    render(<App />);
    expect(await screen.findByText("Tell me your plan.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText(/NSE stocks/i)).toBeInTheDocument());
  });

  it("builds and renders a plan with instrument, reason and disclaimer", async () => {
    render(<App />);
    await screen.findByText(/For how many years/i);
    const inputs = document.querySelectorAll('input[type="number"]');
    fireEvent.change(inputs[1], { target: { value: "25000" } }); // monthly
    fireEvent.change(inputs[2], { target: { value: "15" } }); // horizon
    fireEvent.click(screen.getByRole("button", { name: /Scan the market/i }));

    expect(await screen.findByText("Your plan")).toBeInTheDocument();
    expect(screen.getByText("NIFTYBEES")).toBeInTheDocument();
    expect(screen.getByText(/Tracks the Nifty 50/)).toBeInTheDocument();
    expect(screen.getByText("HDFCBANK")).toBeInTheDocument();
    expect(screen.getByText(/not from a SEBI-registered adviser/i)).toBeInTheDocument();
  });
});

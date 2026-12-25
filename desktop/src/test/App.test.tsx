import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import App from "../App";

const DIGEST = {
  plan: { goal_text: "retire", horizon: "long", risk: "high", monthly_amount: 25000, constraints: "" },
  profile: "aggressive",
  framework: { equity: 80, debt: 10, gold: 10, equity_sector_cap: 30, label: "Aggressive", basis: "x" },
  market_snapshot: { date: "2026-12-21", basis: "intraday open-close", gainers: [], losers: [] },
  sources: [{ n: 1, title: "RBI holds repo rate", url: "http://x/1", source: "Test Wire", published_at: null }],
  digest_md: "## A fitting allocation framework\nAn **Aggressive** model holds about 80% equity.",
  mode: "template",
  model: null,
  disclaimer: "Research and education, not personalized or SEBI-registered advice.",
};

afterEach(() => vi.restoreAllMocks());

describe("App — digest flow", () => {
  it("shows the goals form, then renders the digest after submit", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => DIGEST }));
    render(<App />);

    // starts on the form
    expect(screen.getByText(/What are you investing for/i)).toBeInTheDocument();

    fireEvent.click(screen.getByText(/Build my research digest/i));

    // digest renders: framework, the cited source, and the disclaimer
    await waitFor(() => expect(screen.getByText(/Aggressive framework/i)).toBeInTheDocument(), { timeout: 4000 });
    expect(screen.getByText(/RBI holds repo rate/i)).toBeInTheDocument();
    expect(screen.getAllByText(/not personalized or SEBI-registered advice/i).length).toBeGreaterThanOrEqual(1);
  });
});

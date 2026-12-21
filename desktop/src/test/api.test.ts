import { describe, it, expect } from "vitest";
import { fmtINR, fmtPct } from "../api";

describe("formatting helpers", () => {
  it("formats INR with grouping and no decimals", () => {
    expect(fmtINR(1234567)).toBe("₹12,34,567");
  });
  it("renders em dash for null", () => {
    expect(fmtINR(null)).toBe("—");
    expect(fmtPct(null)).toBe("—");
  });
  it("formats a rate as a percentage", () => {
    expect(fmtPct(0.1234)).toBe("12.3%");
  });
});

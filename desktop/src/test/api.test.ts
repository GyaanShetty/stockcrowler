import { describe, it, expect } from "vitest";
import { rupees } from "../api";

describe("rupees()", () => {
  it("renders zero / falsy as ₹0", () => {
    expect(rupees(0)).toBe("₹0");
    expect(rupees(null)).toBe("₹0");
    expect(rupees(undefined)).toBe("₹0");
  });
  it("groups small amounts the Indian way", () => {
    expect(rupees(45000)).toBe("₹45,000");
  });
  it("compacts lakhs and crores", () => {
    expect(rupees(150000)).toBe("₹1.50 L");
    expect(rupees(12028231)).toBe("₹1.20 cr");
  });
});

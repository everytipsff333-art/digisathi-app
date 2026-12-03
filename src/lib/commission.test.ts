import { describe, expect, it } from "vitest";
import { calculateDemoCommission, shouldCreateDemoCommission } from "./commission";

describe("demo commission rules", () => {
  it("uses the configured fixed product amount rounded to cents", () => {
    expect(calculateDemoCommission(125.456).toFixed(2)).toBe("125.46");
  });

  it("creates commission records only for completed leads with a positive rule", () => {
    expect(shouldCreateDemoCommission("COMPLETED", 50)).toBe(true);
    expect(shouldCreateDemoCommission("APPROVED", 50)).toBe(false);
    expect(shouldCreateDemoCommission("COMPLETED", 0)).toBe(false);
  });

  it("rejects negative configured amounts", () => {
    expect(() => calculateDemoCommission(-1)).toThrow(RangeError);
  });
});

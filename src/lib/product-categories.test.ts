import { describe, expect, it } from "vitest";
import {
  getProductCategory,
  getProductCategoryAliases,
  productCategories,
} from "./product-categories";

describe("product categories", () => {
  it("normalizes existing singular, plural, and case variants", () => {
    expect(getProductCategory("Personal loans")).toBe("Personal Loan");
    expect(getProductCategory("CREDIT cards")).toBe("Credit Cards");
    expect(getProductCategory("Mutual Funds")).toBe("Mutual Fund");
    expect(getProductCategory("unknown")).toBeUndefined();
  });

  it("provides a persisted category alias for every customer-facing category", () => {
    for (const category of productCategories) {
      expect(getProductCategoryAliases(category).length).toBeGreaterThan(0);
    }
  });
});

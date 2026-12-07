import { describe, expect, it } from "vitest";
import {
  canExportReport,
  createCsv,
  isReportType,
  parseDateRange,
} from "./reporting";

describe("reporting helpers", () => {
  it("limits report exports to authorized roles", () => {
    expect(isReportType("campaigns")).toBe(true);
    expect(isReportType("unknown")).toBe(false);
    expect(canExportReport("ADMIN", "campaigns")).toBe(true);
    expect(canExportReport("EMPLOYEE", "payouts")).toBe(false);
    expect(canExportReport("PARTNER", "products")).toBe(false);
    expect(canExportReport("PARTNER", "leads")).toBe(true);
  });

  it("parses inclusive calendar dates into a half-open date range", () => {
    const result = parseDateRange("2026-12-01", "2026-12-07");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.from?.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(result.toExclusive?.toISOString()).toBe("2026-12-08T00:00:00.000Z");
  });

  it("rejects malformed, impossible, and reversed dates", () => {
    expect(parseDateRange("2026-02-30", null).ok).toBe(false);
    expect(parseDateRange("12/01/2026", null).ok).toBe(false);
    expect(parseDateRange("2026-12-08", "2026-12-07").ok).toBe(false);
  });

  it("quotes CSV values and neutralizes spreadsheet formulas", () => {
    expect(createCsv(["Lead", "Notes"], [["DS-1", '=HYPERLINK("https://example.test")']]))
      .toBe('\uFEFF"Lead","Notes"\r\n"DS-1","\'=HYPERLINK(""https://example.test"")"\r\n');
  });
});

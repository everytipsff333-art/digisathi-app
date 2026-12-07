import { describe, expect, it } from "vitest";
import { parseIndiaDateTimeLocal } from "./employee-workflows";

describe("Employee follow-up time", () => {
  it("interprets entered wall-clock time in India Standard Time", () => {
    expect(parseIndiaDateTimeLocal("2026-12-07T10:30")?.toISOString())
      .toBe("2026-12-07T05:00:00.000Z");
  });

  it("rejects malformed or impossible local date-times", () => {
    expect(parseIndiaDateTimeLocal("2026-02-30T10:30")).toBeNull();
    expect(parseIndiaDateTimeLocal("2026-12-07T25:30")).toBeNull();
    expect(parseIndiaDateTimeLocal("not-a-date")).toBeNull();
  });
});

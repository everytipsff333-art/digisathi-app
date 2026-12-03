import { describe, expect, it } from "vitest";
import { hasRole } from "./roles";

describe("hasRole", () => {
  it("allows a role explicitly listed for a panel", () => {
    expect(hasRole("ADMIN", ["ADMIN"])).toBe(true);
  });

  it("does not grant access to another role or an unknown value", () => {
    expect(hasRole("PARTNER", ["ADMIN", "EMPLOYEE"])).toBe(false);
    expect(hasRole("SUPERUSER", ["ADMIN"])).toBe(false);
    expect(hasRole(null, ["PARTNER"])).toBe(false);
  });
});

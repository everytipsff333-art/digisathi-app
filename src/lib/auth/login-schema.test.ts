import { describe, expect, it } from "vitest";
import { loginSchema } from "./login-schema";

describe("loginSchema", () => {
  it("normalizes a valid email address", () => {
    expect(
      loginSchema.parse({ email: "  DEMO@DIGISATHI.TEST ", password: "pass" })
        .email,
    ).toBe("demo@digisathi.test");
  });

  it("rejects malformed email and passwords exceeding bcrypt's byte limit", () => {
    expect(
      loginSchema.safeParse({ email: "not-an-email", password: "pass" }).success,
    ).toBe(false);
    expect(
      loginSchema.safeParse({ email: "demo@example.test", password: "🔒".repeat(19) })
        .success,
    ).toBe(false);
  });
});

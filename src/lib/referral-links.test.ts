import { describe, expect, it } from "vitest";
import { createReferralUrl, hashReferralToken } from "./referral-links";

describe("secure referral link helpers", () => {
  const token = "ab".repeat(32);

  it("hashes only opaque 256-bit hex tokens", () => {
    expect(hashReferralToken(token)).toBe(hashReferralToken(token));
    expect(hashReferralToken(token)).not.toBe(token);
    expect(hashReferralToken("customer=Jane Doe")).toBeNull();
  });

  it("creates a clean public HTTPS URL with no customer data or inherited query", () => {
    expect(createReferralUrl("https://digisathi.example/?customer=private", token))
      .toBe(`https://digisathi.example/refer/${token}`);
  });

  it("rejects insecure production origins and malformed tokens", () => {
    expect(() => createReferralUrl("http://digisathi.example", token)).toThrow();
    expect(() => createReferralUrl("https://digisathi.example", "short")).toThrow();
    expect(createReferralUrl("http://localhost:3000", token)).toBe(`http://localhost:3000/refer/${token}`);
  });
});

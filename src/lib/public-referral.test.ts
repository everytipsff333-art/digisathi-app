import { describe, expect, it } from "vitest";
import { publicReferralSchema } from "./public-referral";

describe("public referral validation", () => {
  const validReferral = {
    token: "ab".repeat(32),
    customerName: "A Customer",
    customerPhone: "9876543210",
    customerState: "State",
    customerDistrict: "District",
    customerPinCode: "123456",
    customerConsent: "on",
  };

  it("accepts a valid single-use referral submission with explicit consent", () => {
    expect(publicReferralSchema.safeParse(validReferral).success).toBe(true);
  });

  it("rejects missing consent and invalid contact/location fields", () => {
    expect(publicReferralSchema.safeParse({ ...validReferral, customerConsent: "" }).success).toBe(false);
    expect(publicReferralSchema.safeParse({ ...validReferral, customerPhone: "123" }).success).toBe(false);
    expect(publicReferralSchema.safeParse({ ...validReferral, customerPinCode: "12345" }).success).toBe(false);
  });
});

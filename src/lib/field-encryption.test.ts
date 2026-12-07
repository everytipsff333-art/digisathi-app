import { afterEach, describe, expect, it } from "vitest";
import {
  decryptField,
  decryptStoredField,
  encryptField,
  maskSensitiveValue,
} from "./field-encryption";

const previousKey = process.env.FIELD_ENCRYPTION_KEY;

afterEach(() => {
  if (previousKey === undefined) {
    delete process.env.FIELD_ENCRYPTION_KEY;
  } else {
    process.env.FIELD_ENCRYPTION_KEY = previousKey;
  }
});

describe("sensitive field encryption", () => {
  it("round-trips values while storing ciphertext rather than plaintext", () => {
    process.env.FIELD_ENCRYPTION_KEY = "a".repeat(64);
    const encrypted = encryptField("ABCD1234EFGH5678");

    expect(encrypted).not.toContain("ABCD1234EFGH5678");
    expect(decryptField(encrypted)).toBe("ABCD1234EFGH5678");
  });

  it("decrypts new encrypted text fields and preserves legacy plaintext rows", () => {
    process.env.FIELD_ENCRYPTION_KEY = "a".repeat(64);
    expect(decryptStoredField(encryptField("Customer Name"))).toBe("Customer Name");
    expect(decryptStoredField("Legacy Customer")).toBe("Legacy Customer");
    expect(decryptStoredField(null)).toBeNull();
  });

  it("requires a correctly sized encryption key", () => {
    process.env.FIELD_ENCRYPTION_KEY = "short";
    expect(() => encryptField("secret")).toThrow(/FIELD_ENCRYPTION_KEY/);
  });

  it("masks sensitive values in listings", () => {
    expect(maskSensitiveValue("ABCD1234")).toBe("••••1234");
    expect(maskSensitiveValue(null)).toBe("Not provided");
  });
});
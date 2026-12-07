import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

function encryptionKey() {
  const configuredKey = process.env.FIELD_ENCRYPTION_KEY;
  if (!configuredKey || !/^[a-fA-F0-9]{64}$/.test(configuredKey)) {
    throw new Error("FIELD_ENCRYPTION_KEY must be configured as 64 hexadecimal characters.");
  }
  return Buffer.from(configuredKey, "hex");
}

export function encryptField(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return [iv, authTag, ciphertext].map((part) => part.toString("base64url")).join(".");
}

export function decryptField(value: string | null | undefined) {
  if (!value) return null;
  const [ivText, authTagText, ciphertextText, extra] = value.split(".");
  if (!ivText || !authTagText || !ciphertextText || extra !== undefined) {
    throw new Error("Encrypted field has an invalid format.");
  }
  const decipher = createDecipheriv(
    "aes-256-gcm",
    encryptionKey(),
    Buffer.from(ivText, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(authTagText, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextText, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

export function maskSensitiveValue(value: string | null | undefined) {
  if (!value) return "Not provided";
  return `••••${value.slice(-4)}`;
}
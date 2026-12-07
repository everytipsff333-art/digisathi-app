import { createHash } from "node:crypto";

const referralTokenPattern = /^[a-f0-9]{64}$/;

export function hashReferralToken(token: string) {
  if (!referralTokenPattern.test(token)) return null;
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function createReferralUrl(baseUrl: string, token: string) {
  if (!referralTokenPattern.test(token)) {
    throw new Error("Referral token has an invalid format.");
  }
  const url = new URL(baseUrl);
  if (url.protocol !== "https:" && url.hostname !== "localhost") {
    throw new Error("Referral links require HTTPS outside local development.");
  }
  if (url.username || url.password) {
    throw new Error("Referral link base URL must not contain credentials.");
  }
  url.pathname = `/refer/${token}`;
  url.search = "";
  url.hash = "";
  return url.toString();
}

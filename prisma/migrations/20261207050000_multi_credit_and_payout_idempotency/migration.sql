-- Preserve existing ledger and payout rows while allowing separate credits
-- for an Action Required lead and its later approval.
DROP INDEX "Commission_leadId_key";
CREATE INDEX "Commission_leadId_idx" ON "Commission"("leadId");

DROP INDEX "WalletTransaction_leadId_key";
CREATE INDEX "WalletTransaction_leadId_idx" ON "WalletTransaction"("leadId");

ALTER TABLE "PayoutRequest" ADD COLUMN "idempotencyKey" TEXT;
CREATE UNIQUE INDEX "PayoutRequest_idempotencyKey_key" ON "PayoutRequest"("idempotencyKey");

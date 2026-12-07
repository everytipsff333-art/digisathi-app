CREATE TABLE "ReferralLink" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "partnerUserId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "leadId" TEXT,

    CONSTRAINT "ReferralLink_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ReferralLink_tokenHash_key" ON "ReferralLink"("tokenHash");
CREATE UNIQUE INDEX "ReferralLink_leadId_key" ON "ReferralLink"("leadId");
CREATE INDEX "ReferralLink_partnerUserId_createdAt_idx" ON "ReferralLink"("partnerUserId", "createdAt");
CREATE INDEX "ReferralLink_expiresAt_idx" ON "ReferralLink"("expiresAt");

ALTER TABLE "ReferralLink"
ADD CONSTRAINT "ReferralLink_partnerUserId_fkey"
FOREIGN KEY ("partnerUserId") REFERENCES "User"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ReferralLink"
ADD CONSTRAINT "ReferralLink_productId_fkey"
FOREIGN KEY ("productId") REFERENCES "Product"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ReferralLink"
ADD CONSTRAINT "ReferralLink_leadId_fkey"
FOREIGN KEY ("leadId") REFERENCES "Lead"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Referral"
ADD COLUMN "consentedAt" TIMESTAMP(3);

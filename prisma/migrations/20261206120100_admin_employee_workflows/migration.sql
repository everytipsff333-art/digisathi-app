CREATE TYPE "CommissionType" AS ENUM ('FIXED', 'PERCENTAGE');
CREATE TYPE "ProfileVerificationStatus" AS ENUM ('NOT_SUBMITTED', 'PENDING', 'APPROVED', 'REJECTED', 'CORRECTIONS_REQUESTED');
CREATE TYPE "PayoutMethod" AS ENUM ('UPI', 'BANK');
CREATE TYPE "WalletTransactionType" AS ENUM ('CREDIT', 'DEBIT');

ALTER TABLE "PartnerProfile"
    ADD COLUMN "address" TEXT,
    ADD COLUMN "panEncrypted" TEXT,
    ADD COLUMN "verificationStatus" "ProfileVerificationStatus" NOT NULL DEFAULT 'NOT_SUBMITTED',
    ADD COLUMN "verificationSubmittedAt" TIMESTAMP(3),
    ADD COLUMN "verificationReviewedAt" TIMESTAMP(3),
    ADD COLUMN "verificationReviewerId" TEXT,
    ADD COLUMN "verificationReason" TEXT;

CREATE INDEX "PartnerProfile_verificationStatus_verificationSubmittedAt_idx"
    ON "PartnerProfile"("verificationStatus", "verificationSubmittedAt");

ALTER TABLE "PartnerProfile"
    ADD CONSTRAINT "PartnerProfile_verificationReviewerId_fkey"
    FOREIGN KEY ("verificationReviewerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Product"
    ADD COLUMN "imageUrl" TEXT,
    ADD COLUMN "termsAndConditions" TEXT NOT NULL DEFAULT '',
    ADD COLUMN "payoutExplanation" TEXT NOT NULL DEFAULT '',
    ADD COLUMN "commissionType" "CommissionType" NOT NULL DEFAULT 'FIXED';

ALTER TABLE "Lead"
    ADD COLUMN "leadCode" TEXT,
    ADD COLUMN "customerName" TEXT,
    ADD COLUMN "customerPhoneEncrypted" TEXT,
    ADD COLUMN "customerState" TEXT,
    ADD COLUMN "customerDistrict" TEXT,
    ADD COLUMN "customerPinCode" TEXT,
    ADD COLUMN "productNameSnapshot" TEXT,
    ADD COLUMN "productCategorySnapshot" TEXT,
    ADD COLUMN "commissionTypeSnapshot" "CommissionType",
    ADD COLUMN "commissionAmountSnapshot" DECIMAL(12,2),
    ADD COLUMN "statusReason" TEXT;

ALTER TABLE "Lead" ALTER COLUMN "status" SET DEFAULT 'RAW';
CREATE UNIQUE INDEX "Lead_leadCode_key" ON "Lead"("leadCode");

ALTER TABLE "PayoutRequest"
    ADD COLUMN "method" "PayoutMethod" NOT NULL DEFAULT 'UPI',
    ADD COLUMN "upiIdEncrypted" TEXT,
    ADD COLUMN "accountHolderName" TEXT,
    ADD COLUMN "bankName" TEXT,
    ADD COLUMN "accountNumberEncrypted" TEXT,
    ADD COLUMN "ifscCode" TEXT,
    ADD COLUMN "acknowledgedAt" TIMESTAMP(3),
    ADD COLUMN "paidAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    ADD COLUMN "paymentReference" TEXT,
    ADD COLUMN "paidAt" TIMESTAMP(3),
    ADD COLUMN "confirmedById" TEXT;

ALTER TABLE "PayoutRequest"
    ADD CONSTRAINT "PayoutRequest_confirmedById_fkey"
    FOREIGN KEY ("confirmedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "PayoutPayment" (
    "id" TEXT NOT NULL,
    "payoutRequestId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "reference" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "confirmedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PayoutPayment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PayoutPayment_idempotencyKey_key" ON "PayoutPayment"("idempotencyKey");
CREATE INDEX "PayoutPayment_payoutRequestId_createdAt_idx" ON "PayoutPayment"("payoutRequestId", "createdAt");

ALTER TABLE "PayoutPayment"
    ADD CONSTRAINT "PayoutPayment_payoutRequestId_fkey"
    FOREIGN KEY ("payoutRequestId") REFERENCES "PayoutRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "PayoutPayment_confirmedById_fkey"
    FOREIGN KEY ("confirmedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "PayoutAllocation" (
    "id" TEXT NOT NULL,
    "payoutPaymentId" TEXT NOT NULL,
    "commissionId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PayoutAllocation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PayoutAllocation_payoutPaymentId_commissionId_key"
    ON "PayoutAllocation"("payoutPaymentId", "commissionId");
CREATE INDEX "PayoutAllocation_commissionId_createdAt_idx"
    ON "PayoutAllocation"("commissionId", "createdAt");

ALTER TABLE "PayoutAllocation"
    ADD CONSTRAINT "PayoutAllocation_payoutPaymentId_fkey"
    FOREIGN KEY ("payoutPaymentId") REFERENCES "PayoutPayment"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "PayoutAllocation_commissionId_fkey"
    FOREIGN KEY ("commissionId") REFERENCES "Commission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "WalletTransaction" (
    "id" TEXT NOT NULL,
    "partnerUserId" TEXT NOT NULL,
    "type" "WalletTransactionType" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "leadId" TEXT,
    "payoutPaymentId" TEXT,
    "actorId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WalletTransaction_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WalletTransaction_leadId_key" ON "WalletTransaction"("leadId");
CREATE UNIQUE INDEX "WalletTransaction_payoutPaymentId_key" ON "WalletTransaction"("payoutPaymentId");
CREATE UNIQUE INDEX "WalletTransaction_idempotencyKey_key" ON "WalletTransaction"("idempotencyKey");
CREATE INDEX "WalletTransaction_partnerUserId_createdAt_idx" ON "WalletTransaction"("partnerUserId", "createdAt");
CREATE INDEX "WalletTransaction_partnerUserId_type_createdAt_idx" ON "WalletTransaction"("partnerUserId", "type", "createdAt");

ALTER TABLE "WalletTransaction"
    ADD CONSTRAINT "WalletTransaction_partnerUserId_fkey"
    FOREIGN KEY ("partnerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "WalletTransaction_actorId_fkey"
    FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "WalletTransaction_leadId_fkey"
    FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "WalletTransaction_payoutPaymentId_fkey"
    FOREIGN KEY ("payoutPaymentId") REFERENCES "PayoutPayment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
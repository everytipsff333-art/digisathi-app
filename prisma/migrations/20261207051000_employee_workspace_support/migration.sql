ALTER TABLE "User"
ADD COLUMN "lastLoginAt" TIMESTAMP(3);

ALTER TABLE "PartnerProfile"
ADD COLUMN "phoneEncrypted" TEXT;

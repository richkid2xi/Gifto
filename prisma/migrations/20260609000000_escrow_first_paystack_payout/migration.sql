ALTER TYPE "TransferStatus" ADD VALUE IF NOT EXISTS 'CLAIMING';
ALTER TYPE "TransferStatus" ADD VALUE IF NOT EXISTS 'ESCROW_SETTLED';
ALTER TYPE "TransferStatus" ADD VALUE IF NOT EXISTS 'PAYOUT_INITIATED';
ALTER TYPE "TransferStatus" ADD VALUE IF NOT EXISTS 'PAYOUT_FAILED';
ALTER TYPE "TransferStatus" ADD VALUE IF NOT EXISTS 'COMPLETED';
ALTER TYPE "PayoutStatus" ADD VALUE IF NOT EXISTS 'PENDING';

ALTER TABLE "Transfer"
    ADD COLUMN "settlementSignature" TEXT,
    ADD COLUMN "settlementTransaction" TEXT,
    ADD COLUMN "settlementLastValidBlockHeight" BIGINT,
    ADD COLUMN "settledAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "Transfer_settlementSignature_key"
    ON "Transfer"("settlementSignature");

ALTER TABLE "Payout"
    ADD COLUMN "recipientCode" TEXT,
    ADD COLUMN "providerEventAt" TIMESTAMP(3),
    ADD COLUMN "submissionLeaseUntil" TIMESTAMP(3);

CREATE TABLE "ClaimSession" (
    "id" UUID NOT NULL,
    "transferId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ClaimSession_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ClaimSession_tokenHash_key" ON "ClaimSession"("tokenHash");
CREATE INDEX "ClaimSession_transferId_expiresAt_idx" ON "ClaimSession"("transferId", "expiresAt");

CREATE TABLE "ProviderWebhookEvent" (
    "id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "eventTime" TIMESTAMP(3) NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProviderWebhookEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ProviderWebhookEvent_provider_eventId_key"
    ON "ProviderWebhookEvent"("provider", "eventId");
CREATE INDEX "ProviderWebhookEvent_provider_reference_eventTime_idx"
    ON "ProviderWebhookEvent"("provider", "reference", "eventTime");

ALTER TABLE "ClaimSession"
    ADD CONSTRAINT "ClaimSession_transferId_fkey"
    FOREIGN KEY ("transferId") REFERENCES "Transfer"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

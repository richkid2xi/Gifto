-- CreateEnum
CREATE TYPE "TransferAsset" AS ENUM ('SOL', 'USDC', 'PYTH');

-- CreateEnum
CREATE TYPE "TransferStatus" AS ENUM ('PREPARING', 'LOCKED', 'CLAIMED', 'PAYOUT_PENDING', 'PAID_OUT', 'EXPIRED', 'REFUNDED', 'FAILED');

-- CreateEnum
CREATE TYPE "PayoutStatus" AS ENUM ('QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED');

-- CreateTable
CREATE TABLE "Quote" (
    "id" UUID NOT NULL,
    "senderWallet" TEXT NOT NULL,
    "asset" "TransferAsset" NOT NULL,
    "amountGhs" DECIMAL(36,12) NOT NULL,
    "tokenPriceGhs" DECIMAL(36,18) NOT NULL,
    "amountToken" DECIMAL(36,18) NOT NULL,
    "amountAtomic" BIGINT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Quote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Transfer" (
    "id" UUID NOT NULL,
    "senderWallet" TEXT NOT NULL,
    "recipientName" TEXT NOT NULL,
    "message" TEXT,
    "asset" "TransferAsset" NOT NULL,
    "amountGhs" DECIMAL(36,12) NOT NULL,
    "amountToken" DECIMAL(36,18) NOT NULL,
    "amountAtomic" BIGINT NOT NULL,
    "mintAddress" TEXT,
    "escrowAddress" TEXT,
    "chainGiftId" TEXT NOT NULL,
    "transactionSignature" TEXT,
    "status" "TransferStatus" NOT NULL DEFAULT 'PREPARING',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Transfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClaimToken" (
    "id" UUID NOT NULL,
    "transferId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "redeemedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClaimToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PinVerification" (
    "id" UUID NOT NULL,
    "transferId" UUID NOT NULL,
    "pinHash" TEXT NOT NULL,
    "salt" TEXT NOT NULL,
    "failedAttempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PinVerification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TransferStatusEvent" (
    "id" UUID NOT NULL,
    "transferId" UUID NOT NULL,
    "fromStatus" "TransferStatus",
    "toStatus" "TransferStatus" NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TransferStatusEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payout" (
    "id" UUID NOT NULL,
    "transferId" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "status" "PayoutStatus" NOT NULL DEFAULT 'QUEUED',
    "amountGhs" DECIMAL(36,12) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'GHS',
    "idempotencyKey" TEXT NOT NULL,
    "providerReference" TEXT,
    "failureCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Payout_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Quote_senderWallet_expiresAt_idx" ON "Quote"("senderWallet", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Transfer_chainGiftId_key" ON "Transfer"("chainGiftId");

-- CreateIndex
CREATE UNIQUE INDEX "Transfer_transactionSignature_key" ON "Transfer"("transactionSignature");

-- CreateIndex
CREATE INDEX "Transfer_senderWallet_createdAt_idx" ON "Transfer"("senderWallet", "createdAt");

-- CreateIndex
CREATE INDEX "Transfer_status_expiresAt_idx" ON "Transfer"("status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "ClaimToken_transferId_key" ON "ClaimToken"("transferId");

-- CreateIndex
CREATE UNIQUE INDEX "ClaimToken_tokenHash_key" ON "ClaimToken"("tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "PinVerification_transferId_key" ON "PinVerification"("transferId");

-- CreateIndex
CREATE INDEX "TransferStatusEvent_transferId_createdAt_idx" ON "TransferStatusEvent"("transferId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Payout_idempotencyKey_key" ON "Payout"("idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "Payout_providerReference_key" ON "Payout"("providerReference");

-- CreateIndex
CREATE INDEX "Payout_transferId_createdAt_idx" ON "Payout"("transferId", "createdAt");

-- CreateIndex
CREATE INDEX "Payout_status_createdAt_idx" ON "Payout"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "ClaimToken" ADD CONSTRAINT "ClaimToken_transferId_fkey" FOREIGN KEY ("transferId") REFERENCES "Transfer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PinVerification" ADD CONSTRAINT "PinVerification_transferId_fkey" FOREIGN KEY ("transferId") REFERENCES "Transfer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransferStatusEvent" ADD CONSTRAINT "TransferStatusEvent_transferId_fkey" FOREIGN KEY ("transferId") REFERENCES "Transfer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_transferId_fkey" FOREIGN KEY ("transferId") REFERENCES "Transfer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

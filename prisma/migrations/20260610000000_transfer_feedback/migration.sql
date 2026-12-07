CREATE TABLE "GiftFeedback" (
    "id" UUID NOT NULL,
    "transferId" UUID NOT NULL,
    "message" VARCHAR(140),
    "reaction" VARCHAR(16),
    "rating" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "GiftFeedback_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "GiftFeedback_transferId_key" ON "GiftFeedback"("transferId");

ALTER TABLE "GiftFeedback"
    ADD CONSTRAINT "GiftFeedback_transferId_fkey"
    FOREIGN KEY ("transferId") REFERENCES "Transfer"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "WalletAuthChallenge" (
    "id" UUID NOT NULL,
    "walletAddress" TEXT NOT NULL,
    "nonceHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WalletAuthChallenge_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WalletAuthChallenge_nonceHash_key" ON "WalletAuthChallenge"("nonceHash");
CREATE INDEX "WalletAuthChallenge_walletAddress_expiresAt_idx"
    ON "WalletAuthChallenge"("walletAddress", "expiresAt");

CREATE TABLE "WalletAccessSession" (
    "id" UUID NOT NULL,
    "walletAddress" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WalletAccessSession_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WalletAccessSession_tokenHash_key" ON "WalletAccessSession"("tokenHash");
CREATE INDEX "WalletAccessSession_walletAddress_expiresAt_idx"
    ON "WalletAccessSession"("walletAddress", "expiresAt");

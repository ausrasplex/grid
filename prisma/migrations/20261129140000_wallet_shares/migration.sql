-- CreateTable
CREATE TABLE "WalletShare" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "tokenEnc" TEXT NOT NULL,
    "credentialIds" JSONB NOT NULL,
    "allowDownload" BOOLEAN NOT NULL DEFAULT false,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "pinHash" TEXT,
    "failedPinCount" INTEGER NOT NULL DEFAULT 0,
    "pinLockedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "lastOpenedAt" TIMESTAMP(3),
    "openCount" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "WalletShare_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WalletShareView" (
    "id" TEXT NOT NULL,
    "shareId" TEXT NOT NULL,
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WalletShareView_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WalletShare_tokenHash_key" ON "WalletShare"("tokenHash");

-- CreateIndex
CREATE INDEX "WalletShare_userId_revokedAt_idx" ON "WalletShare"("userId", "revokedAt");

-- CreateIndex
CREATE INDEX "WalletShareView_shareId_openedAt_idx" ON "WalletShareView"("shareId", "openedAt");

-- AddForeignKey
ALTER TABLE "WalletShareView" ADD CONSTRAINT "WalletShareView_shareId_fkey" FOREIGN KEY ("shareId") REFERENCES "WalletShare"("id") ON DELETE CASCADE ON UPDATE CASCADE;


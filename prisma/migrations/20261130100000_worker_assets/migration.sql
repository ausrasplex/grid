-- CreateEnum
CREATE TYPE "WorkerAssetDocumentKind" AS ENUM ('MANUAL', 'WARRANTY', 'LINK', 'RECEIPT', 'CERTIFICATE', 'PHOTO', 'OTHER');

-- CreateEnum
CREATE TYPE "WorkerAssetCheckResult" AS ENUM ('PASS', 'FAIL');

-- CreateTable
CREATE TABLE "WorkerAsset" (
    "id" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'other',
    "make" TEXT,
    "model" TEXT,
    "serial" TEXT,
    "productUrl" TEXT,
    "store" TEXT,
    "purchasedOn" DATE,
    "warrantyEndsOn" DATE,
    "purchasePrice" DECIMAL(12,2),
    "replacementValue" DECIMAL(12,2),
    "replacementFromPrices" BOOLEAN NOT NULL DEFAULT false,
    "photoFileId" TEXT,
    "notes" TEXT,
    "partsEnabled" BOOLEAN NOT NULL DEFAULT false,
    "serviceEnabled" BOOLEAN NOT NULL DEFAULT false,
    "docSetId" TEXT,
    "tagCode" TEXT NOT NULL,
    "lentTo" TEXT,
    "lentOn" DATE,
    "lentDueBack" DATE,
    "nextServiceDue" DATE,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "WorkerAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkerAssetPart" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "make" TEXT,
    "model" TEXT,
    "serial" TEXT,
    "warrantyEndsOn" DATE,
    "photoFileId" TEXT,
    "notes" TEXT,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "WorkerAssetPart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkerAssetLink" (
    "aId" TEXT NOT NULL,
    "bId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkerAssetLink_pkey" PRIMARY KEY ("aId","bId")
);

-- CreateTable
CREATE TABLE "WorkerAssetLoan" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "person" TEXT NOT NULL,
    "lentOn" DATE NOT NULL,
    "dueBack" DATE,
    "returnedOn" DATE,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkerAssetLoan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkerAssetDocument" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "partId" TEXT,
    "kind" "WorkerAssetDocumentKind" NOT NULL,
    "title" TEXT NOT NULL,
    "fileId" TEXT,
    "url" TEXT,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "WorkerAssetDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkerAssetRoutine" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "everyMonths" INTEGER,
    "mustPass" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "WorkerAssetRoutine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkerAssetCheck" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "routineIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "title" TEXT NOT NULL,
    "result" "WorkerAssetCheckResult" NOT NULL DEFAULT 'PASS',
    "doneBy" TEXT,
    "tagColour" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "WorkerAssetCheck_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkerAssetPriceSource" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "label" TEXT,
    "selector" TEXT,
    "lastPrice" DECIMAL(12,2),
    "lastOkAt" TIMESTAMP(3),
    "lastCheckedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "failingSince" TIMESTAMP(3),
    "pendingPrice" DECIMAL(12,2),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkerAssetPriceSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkerAssetPriceCheck" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'AUD',
    "inStock" BOOLEAN,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkerAssetPriceCheck_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkerAssetSettings" (
    "userId" TEXT NOT NULL,
    "showName" BOOLEAN NOT NULL DEFAULT true,
    "contactPhone" TEXT,
    "message" TEXT,
    "stickerLayout" TEXT NOT NULL DEFAULT 'a4-21',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkerAssetSettings_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE UNIQUE INDEX "WorkerAsset_tagCode_key" ON "WorkerAsset"("tagCode");

-- CreateIndex
CREATE INDEX "WorkerAsset_ownerUserId_deletedAt_idx" ON "WorkerAsset"("ownerUserId", "deletedAt");

-- CreateIndex
CREATE INDEX "WorkerAsset_docSetId_idx" ON "WorkerAsset"("docSetId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkerAsset_ownerUserId_number_key" ON "WorkerAsset"("ownerUserId", "number");

-- CreateIndex
CREATE INDEX "WorkerAssetPart_assetId_idx" ON "WorkerAssetPart"("assetId");

-- CreateIndex
CREATE INDEX "WorkerAssetLink_bId_idx" ON "WorkerAssetLink"("bId");

-- CreateIndex
CREATE INDEX "WorkerAssetLoan_assetId_lentOn_idx" ON "WorkerAssetLoan"("assetId", "lentOn");

-- CreateIndex
CREATE INDEX "WorkerAssetDocument_assetId_idx" ON "WorkerAssetDocument"("assetId");

-- CreateIndex
CREATE INDEX "WorkerAssetDocument_partId_idx" ON "WorkerAssetDocument"("partId");

-- CreateIndex
CREATE INDEX "WorkerAssetRoutine_assetId_idx" ON "WorkerAssetRoutine"("assetId");

-- CreateIndex
CREATE INDEX "WorkerAssetCheck_assetId_date_idx" ON "WorkerAssetCheck"("assetId", "date");

-- CreateIndex
CREATE INDEX "WorkerAssetPriceSource_assetId_idx" ON "WorkerAssetPriceSource"("assetId");

-- CreateIndex
CREATE INDEX "WorkerAssetPriceSource_lastCheckedAt_idx" ON "WorkerAssetPriceSource"("lastCheckedAt");

-- CreateIndex
CREATE INDEX "WorkerAssetPriceCheck_sourceId_checkedAt_idx" ON "WorkerAssetPriceCheck"("sourceId", "checkedAt");

-- AddForeignKey
ALTER TABLE "WorkerAssetPart" ADD CONSTRAINT "WorkerAssetPart_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "WorkerAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkerAssetLink" ADD CONSTRAINT "WorkerAssetLink_aId_fkey" FOREIGN KEY ("aId") REFERENCES "WorkerAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkerAssetLink" ADD CONSTRAINT "WorkerAssetLink_bId_fkey" FOREIGN KEY ("bId") REFERENCES "WorkerAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkerAssetLoan" ADD CONSTRAINT "WorkerAssetLoan_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "WorkerAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkerAssetDocument" ADD CONSTRAINT "WorkerAssetDocument_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "WorkerAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkerAssetDocument" ADD CONSTRAINT "WorkerAssetDocument_partId_fkey" FOREIGN KEY ("partId") REFERENCES "WorkerAssetPart"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkerAssetRoutine" ADD CONSTRAINT "WorkerAssetRoutine_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "WorkerAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkerAssetCheck" ADD CONSTRAINT "WorkerAssetCheck_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "WorkerAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkerAssetPriceSource" ADD CONSTRAINT "WorkerAssetPriceSource_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "WorkerAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkerAssetPriceCheck" ADD CONSTRAINT "WorkerAssetPriceCheck_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "WorkerAssetPriceSource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

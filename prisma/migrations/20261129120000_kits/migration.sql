-- AlterTable
ALTER TABLE "QuoteLine" ADD COLUMN     "customRate" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "kitDetail" TEXT,
ADD COLUMN     "kitDisplay" TEXT,
ADD COLUMN     "kitFixed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "kitGroup" TEXT,
ADD COLUMN     "kitId" TEXT,
ADD COLUMN     "kitName" TEXT,
ADD COLUMN     "kitQty" DECIMAL(12,3),
ADD COLUMN     "markupFrom" TEXT,
ADD COLUMN     "markupPct" DECIMAL(7,2);

-- CreateTable
CREATE TABLE "Kit" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "category" TEXT,
    "pricing" TEXT NOT NULL DEFAULT 'ADD_UP',
    "fixedSell" DECIMAL(12,2),
    "markupPct" DECIMAL(7,2),
    "display" TEXT NOT NULL DEFAULT 'LINE',
    "timesUsed" INTEGER NOT NULL DEFAULT 0,
    "lastUsedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Kit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KitLine" (
    "id" TEXT NOT NULL,
    "kitId" TEXT NOT NULL,
    "sort" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "priceItemId" TEXT,
    "description" TEXT NOT NULL,
    "qty" DECIMAL(12,3) NOT NULL,
    "unit" TEXT NOT NULL DEFAULT 'each',
    "sell" DECIMAL(12,2),
    "cost" DECIMAL(12,2),
    "customRate" BOOLEAN NOT NULL DEFAULT false,
    "markupPct" DECIMAL(7,2),
    "optional" BOOLEAN NOT NULL DEFAULT false,
    "wholeUnits" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "KitLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KitSettings" (
    "companyId" TEXT NOT NULL,
    "display" TEXT NOT NULL DEFAULT 'PER_KIT',
    "marginTargetPct" DECIMAL(7,2),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KitSettings_pkey" PRIMARY KEY ("companyId")
);

-- CreateIndex
CREATE INDEX "Kit_companyId_idx" ON "Kit"("companyId");

-- CreateIndex
CREATE INDEX "KitLine_kitId_sort_idx" ON "KitLine"("kitId", "sort");

-- AddForeignKey
ALTER TABLE "KitLine" ADD CONSTRAINT "KitLine_kitId_fkey" FOREIGN KEY ("kitId") REFERENCES "Kit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

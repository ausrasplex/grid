-- AlterTable
ALTER TABLE "Quote" ADD COLUMN     "completedAt" TIMESTAMP(3),
ADD COLUMN     "lastVariationNumber" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "variationNumber" INTEGER,
ADD COLUMN     "variationOfId" TEXT;

-- CreateIndex
CREATE INDEX "Quote_variationOfId_idx" ON "Quote"("variationOfId");

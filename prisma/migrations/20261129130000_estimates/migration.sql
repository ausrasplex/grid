-- AlterEnum
ALTER TYPE "QuoteStatus" ADD VALUE 'CONVERTED';

-- AlterTable
ALTER TABLE "KitSettings" ADD COLUMN     "estimateRangePct" DECIMAL(5,2),
ADD COLUMN     "estimatesOn" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "Quote" ADD COLUMN     "fromEstimateId" TEXT,
ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'QUOTE',
ADD COLUMN     "rangePct" DECIMAL(5,2),
ADD COLUMN     "turnedIntoQuoteId" TEXT;

-- AlterTable
ALTER TABLE "TaxSettings" ADD COLUMN     "estimatePrefix" TEXT NOT NULL DEFAULT 'E-';

-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "quoteStage" TEXT;

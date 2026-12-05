-- AlterTable
ALTER TABLE "Client" ADD COLUMN     "materialMarkupPct" DECIMAL(7,2);

-- AlterTable
ALTER TABLE "ClientBusiness" ADD COLUMN     "materialMarkupPct" DECIMAL(7,2);

-- AlterTable
ALTER TABLE "MaterialCategory" ADD COLUMN     "markupPct" DECIMAL(7,2);

-- AlterTable
ALTER TABLE "ProjectCompany" ADD COLUMN     "materialMarkupPct" DECIMAL(7,2);

-- AlterTable
ALTER TABLE "Quote" ADD COLUMN     "markupContext" JSONB;

-- AlterTable
ALTER TABLE "QuoteLine" ADD COLUMN     "categoryId" TEXT;

-- CreateTable
CREATE TABLE "MaterialMarkupSettings" (
    "companyId" TEXT NOT NULL,
    "businessPct" DECIMAL(7,2),
    "markupOrder" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MaterialMarkupSettings_pkey" PRIMARY KEY ("companyId")
);

-- Material lines already on quotes get their material's category, so the
-- business's category markups can price them (docs/materials-block.md §8).
UPDATE "QuoteLine" AS line
SET "categoryId" = material."categoryId"
FROM "PriceItem" AS item
JOIN "Material" AS material ON material."id" = item."materialId"
WHERE line."priceItemId" = item."id" AND line."kind" = 'MATERIAL' AND material."categoryId" IS NOT NULL;

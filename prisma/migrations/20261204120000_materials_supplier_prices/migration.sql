-- AlterTable
ALTER TABLE "Material" ADD COLUMN     "barcode" TEXT,
ADD COLUMN     "categoryId" TEXT,
ADD COLUMN     "cost" DECIMAL(14,4),
ADD COLUMN     "costUpdatedAt" TIMESTAMP(3),
ADD COLUMN     "supplierId" TEXT,
ADD COLUMN     "unit" TEXT NOT NULL DEFAULT 'each';

-- CreateTable
CREATE TABLE "MaterialCategory" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "parentId" TEXT,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "MaterialCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MaterialSupplier" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "account" TEXT,
    "mapping" JSONB,
    "lastImportAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "MaterialSupplier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MaterialSupplierPrice" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT,
    "tradePrice" DECIMAL(14,4),
    "listPrice" DECIMAL(14,4),
    "unit" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MaterialSupplierPrice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MaterialCostHistory" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "supplierId" TEXT,
    "cost" DECIMAL(14,4),
    "previous" DECIMAL(14,4),
    "source" TEXT NOT NULL,
    "importId" TEXT,
    "userId" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MaterialCostHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MaterialImport" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "fileName" TEXT,
    "rows" INTEGER NOT NULL,
    "added" INTEGER NOT NULL,
    "linked" INTEGER NOT NULL,
    "updated" INTEGER NOT NULL,
    "unchanged" INTEGER NOT NULL,
    "skipped" INTEGER NOT NULL,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MaterialImport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MaterialCategory_companyId_parentId_idx" ON "MaterialCategory"("companyId", "parentId");

-- CreateIndex
CREATE INDEX "MaterialSupplier_companyId_idx" ON "MaterialSupplier"("companyId");

-- CreateIndex
CREATE INDEX "MaterialSupplierPrice_materialId_idx" ON "MaterialSupplierPrice"("materialId");

-- CreateIndex
CREATE UNIQUE INDEX "MaterialSupplierPrice_supplierId_code_key" ON "MaterialSupplierPrice"("supplierId", "code");

-- CreateIndex
CREATE INDEX "MaterialCostHistory_materialId_at_idx" ON "MaterialCostHistory"("materialId", "at");

-- CreateIndex
CREATE INDEX "MaterialImport_supplierId_createdAt_idx" ON "MaterialImport"("supplierId", "createdAt");

-- CreateIndex
CREATE INDEX "Material_categoryId_idx" ON "Material"("categoryId");

-- CreateIndex
CREATE INDEX "Material_companyId_model_idx" ON "Material"("companyId", "model");

-- AddForeignKey
ALTER TABLE "Material" ADD CONSTRAINT "Material_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "MaterialCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Material" ADD CONSTRAINT "Material_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "MaterialSupplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaterialCategory" ADD CONSTRAINT "MaterialCategory_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "MaterialCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaterialSupplierPrice" ADD CONSTRAINT "MaterialSupplierPrice_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "MaterialSupplier"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaterialSupplierPrice" ADD CONSTRAINT "MaterialSupplierPrice_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaterialCostHistory" ADD CONSTRAINT "MaterialCostHistory_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaterialImport" ADD CONSTRAINT "MaterialImport_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "MaterialSupplier"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Costs move to Materials (docs/materials-block.md §6): each material takes
-- the cost of its price list item (the latest changed, when it has several).
UPDATE "Material" AS material
SET "cost" = item."cost", "unit" = item."unit", "costUpdatedAt" = item."updatedAt"
FROM (
  SELECT DISTINCT ON ("materialId") "materialId", "cost", "unit", "updatedAt"
  FROM "PriceItem"
  WHERE "materialId" IS NOT NULL AND "deletedAt" IS NULL AND "cost" IS NOT NULL
  ORDER BY "materialId", "updatedAt" DESC
) AS item
WHERE material."id" = item."materialId";

-- Suppliers typed on price list items become the business's suppliers, and
-- their codes become supplier prices, so the first import finds them.
INSERT INTO "MaterialSupplier" ("id", "companyId", "name", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, "companyId", MIN(TRIM("supplier")), NOW(), NOW()
FROM "PriceItem"
WHERE "supplier" IS NOT NULL AND TRIM("supplier") <> '' AND "materialId" IS NOT NULL AND "deletedAt" IS NULL
GROUP BY "companyId", LOWER(TRIM("supplier"));

INSERT INTO "MaterialSupplierPrice" ("id", "companyId", "supplierId", "materialId", "code", "tradePrice", "unit", "createdAt", "updatedAt")
SELECT DISTINCT ON (supplier."id", TRIM(item."supplierCode"))
  gen_random_uuid()::text, item."companyId", supplier."id", item."materialId", TRIM(item."supplierCode"), item."cost", item."unit", NOW(), NOW()
FROM "PriceItem" AS item
JOIN "MaterialSupplier" AS supplier ON supplier."companyId" = item."companyId" AND LOWER(supplier."name") = LOWER(TRIM(item."supplier"))
WHERE item."materialId" IS NOT NULL AND item."deletedAt" IS NULL AND item."supplierCode" IS NOT NULL AND TRIM(item."supplierCode") <> ''
ORDER BY supplier."id", TRIM(item."supplierCode"), item."updatedAt" DESC;

UPDATE "Material" AS material
SET "supplierId" = price."supplierId"
FROM (
  SELECT DISTINCT ON ("materialId") "materialId", "supplierId" FROM "MaterialSupplierPrice" ORDER BY "materialId", "updatedAt" DESC
) AS price
WHERE material."id" = price."materialId";

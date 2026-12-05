-- Materials part 5 step 4 (docs/materials-block.md §8): the price list
-- becomes Labour & set prices. Everything that pointed at a price list
-- *material* item now points at the Material itself, then those items go.

-- Quote lines: the material instead of its price list item (their prices were
-- worked out when they were added and stay as they are).
UPDATE "QuoteLine" AS line
SET "materialId" = item."materialId", "priceItemId" = NULL
FROM "PriceItem" AS item
WHERE line."priceItemId" = item."id" AND item."kind" = 'MATERIAL' AND item."materialId" IS NOT NULL;

-- Kit lines the same.
UPDATE "KitLine" AS line
SET "materialId" = item."materialId", "priceItemId" = NULL
FROM "PriceItem" AS item
WHERE line."priceItemId" = item."id" AND item."kind" = 'MATERIAL' AND item."materialId" IS NOT NULL;

-- Take-off icon numbers link straight to the Material.
UPDATE "JobIconVersion" AS version
SET "materialId" = item."materialId", "priceItemId" = NULL
FROM "PriceItem" AS item
WHERE version."priceItemId" = item."id" AND item."kind" = 'MATERIAL' AND item."materialId" IS NOT NULL;

-- A material item with no Material (from before Materials part 1) was a set
-- price in all but name: it stays, as a Set price.
UPDATE "PriceItem" SET "kind" = 'SET' WHERE "kind" = 'MATERIAL' AND "materialId" IS NULL;

-- The price list's material items: everything now uses the Material.
DELETE FROM "PriceItem" WHERE "kind" = 'MATERIAL';

-- DropIndex
DROP INDEX IF EXISTS "PriceItem_materialId_idx";

-- AlterTable
ALTER TABLE "PriceItem" DROP COLUMN "materialId";

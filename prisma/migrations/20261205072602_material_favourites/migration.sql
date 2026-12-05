-- CreateTable
CREATE TABLE "MaterialFavourite" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MaterialFavourite_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MaterialFavourite_companyId_userId_idx" ON "MaterialFavourite"("companyId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "MaterialFavourite_userId_materialId_key" ON "MaterialFavourite"("userId", "materialId");

-- AddForeignKey
ALTER TABLE "MaterialFavourite" ADD CONSTRAINT "MaterialFavourite_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Price list stars on material items move to Materials, as each person's own
-- Favourites (docs/materials-block.md §7): every active member of the business
-- gets them, so nobody loses their pinned list on the day. Each person can
-- un-star what they don't want. Labour items keep the price list's star.
INSERT INTO "MaterialFavourite" ("id", "companyId", "userId", "materialId", "createdAt")
SELECT gen_random_uuid()::text, starred."companyId", member."userId", starred."materialId", CURRENT_TIMESTAMP
FROM (
    SELECT DISTINCT item."companyId", item."materialId"
    FROM "PriceItem" AS item
    JOIN "Material" AS material ON material."id" = item."materialId" AND material."companyId" = item."companyId"
    WHERE item."favourite" = true AND item."materialId" IS NOT NULL AND item."deletedAt" IS NULL
) AS starred
JOIN "Membership" AS member ON member."companyId" = starred."companyId" AND member."status" = 'ACTIVE'
ON CONFLICT ("userId", "materialId") DO NOTHING;

UPDATE "PriceItem" SET "favourite" = false WHERE "favourite" = true AND "materialId" IS NOT NULL;

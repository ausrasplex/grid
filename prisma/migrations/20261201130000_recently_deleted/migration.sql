-- AlterTable
ALTER TABLE "Asset" ADD COLUMN     "deletedById" TEXT;

-- AlterTable
ALTER TABLE "Client" ADD COLUMN     "deletedById" TEXT;

-- AlterTable
ALTER TABLE "ClientBusiness" ADD COLUMN     "deletedById" TEXT;

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "deletedById" TEXT;

-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "deletedById" TEXT;

-- AlterTable
ALTER TABLE "Quote" ADD COLUMN     "deletedById" TEXT;

-- AlterTable
ALTER TABLE "Site" ADD COLUMN     "deletedById" TEXT;

-- AlterTable
ALTER TABLE "Visit" ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "deletedById" TEXT;

-- CreateTable
CREATE TABLE "NumberFloor" (
    "companyId" TEXT NOT NULL,
    "series" TEXT NOT NULL,
    "highest" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NumberFloor_pkey" PRIMARY KEY ("companyId","series")
);

-- Things deleted before Recently deleted covered them (never-sent quote
-- drafts, removed clients and client businesses) get the full Recently
-- deleted time from today, so nothing old disappears the first night.
-- Assets deleted before now already lost their photos: they're left as they
-- are and the clean-up removes what's left of them.
UPDATE "Quote" SET "deletedAt" = now() WHERE "deletedAt" IS NOT NULL;
UPDATE "Client" SET "deletedAt" = now() WHERE "deletedAt" IS NOT NULL;
UPDATE "ClientBusiness" SET "deletedAt" = now() WHERE "deletedAt" IS NOT NULL;

-- Lists hide what's in Recently deleted.
CREATE INDEX "Invoice_companyId_deletedAt_idx" ON "Invoice"("companyId", "deletedAt");
CREATE INDEX "Visit_projectId_deletedAt_idx" ON "Visit"("projectId", "deletedAt");

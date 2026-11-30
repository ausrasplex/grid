-- AlterTable
ALTER TABLE "StoredFile" ADD COLUMN     "ownerUserId" TEXT,
ALTER COLUMN "companyId" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "StoredFile_ownerUserId_idx" ON "StoredFile"("ownerUserId");

-- My Assets' photos and files are the worker's own, never a business's.
UPDATE "StoredFile" SET "ownerUserId" = "createdById", "companyId" = NULL WHERE "blockId" = 'workerassets' AND "createdById" IS NOT NULL;

-- AlterTable
ALTER TABLE "StoredFile" ADD COLUMN     "ownerUserId" TEXT,
ALTER COLUMN "companyId" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "StoredFile_ownerUserId_idx" ON "StoredFile"("ownerUserId");

-- My Assets' photos and files are the worker's own, never a business's.
UPDATE "StoredFile" SET "ownerUserId" = "createdById", "companyId" = NULL WHERE "blockId" = 'workerassets' AND "createdById" IS NOT NULL;

-- Wallet card photos are the person's own too: moved off the business they were added in.
UPDATE "StoredFile" AS file SET "ownerUserId" = credential."userId", "companyId" = NULL
FROM "Credential" AS credential
WHERE file."blockId" = 'credentials' AND (credential."frontFileId" = file.id OR credential."backFileId" = file.id);

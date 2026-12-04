
-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "lastResentAt" TIMESTAMP(3),
ADD COLUMN     "resentCount" INTEGER NOT NULL DEFAULT 0;


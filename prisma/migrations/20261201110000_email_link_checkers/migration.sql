-- AlterTable
ALTER TABLE "SentEmail" ADD COLUMN     "checkerCount" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "SentEmailView" ADD COLUMN     "checkerReason" TEXT,
ADD COLUMN     "hostname" TEXT;

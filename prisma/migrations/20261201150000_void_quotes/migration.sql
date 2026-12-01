-- AlterEnum
ALTER TYPE "QuoteStatus" ADD VALUE 'VOID';

-- AlterTable
ALTER TABLE "Quote" ADD COLUMN     "redoOfId" TEXT,
ADD COLUMN     "voidReason" TEXT,
ADD COLUMN     "voidedAt" TIMESTAMP(3);

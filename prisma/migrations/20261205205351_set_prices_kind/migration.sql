-- AlterEnum
ALTER TYPE "PriceItemKind" ADD VALUE 'SET';

-- AlterTable
ALTER TABLE "JobIconVersion" ADD COLUMN     "materialId" TEXT;

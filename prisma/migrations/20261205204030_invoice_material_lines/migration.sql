-- AlterTable
ALTER TABLE "InvoiceLine" ADD COLUMN     "cost" DECIMAL(12,2),
ADD COLUMN     "markupFrom" TEXT,
ADD COLUMN     "markupLabel" TEXT,
ADD COLUMN     "markupPct" DECIMAL(7,2),
ADD COLUMN     "materialId" TEXT;

-- AlterTable
ALTER TABLE "InvoiceSettings" ADD COLUMN     "receiptMessage" TEXT,
ADD COLUMN     "receiptOnPaid" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "receiptTitle" TEXT NOT NULL DEFAULT 'Receipt';

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "receiptSentAt" TIMESTAMP(3),
ADD COLUMN     "receiptSentTo" TEXT;

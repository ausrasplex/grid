-- AlterTable
ALTER TABLE "ChecklistItem" ADD COLUMN     "standards" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "InvoiceLine" ADD COLUMN     "standards" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "KitLine" ADD COLUMN     "standards" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "QuoteLine" ADD COLUMN     "standards" JSONB NOT NULL DEFAULT '[]';

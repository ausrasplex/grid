-- AlterTable
ALTER TABLE "Quote" ADD COLUMN     "termsChoice" TEXT NOT NULL DEFAULT 'TEMPLATE',
ADD COLUMN     "termsDocId" TEXT,
ADD COLUMN     "termsPlacement" TEXT;

-- CreateTable
CREATE TABLE "QuoteTermsDoc" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "currentVersionId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "archivedAt" TIMESTAMP(3),

    CONSTRAINT "QuoteTermsDoc_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuoteTermsVersion" (
    "id" TEXT NOT NULL,
    "docId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "fileId" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "pages" INTEGER NOT NULL,
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuoteTermsVersion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "QuoteTermsDoc_companyId_idx" ON "QuoteTermsDoc"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "QuoteTermsVersion_docId_number_key" ON "QuoteTermsVersion"("docId", "number");

-- AddForeignKey
ALTER TABLE "QuoteTermsVersion" ADD CONSTRAINT "QuoteTermsVersion_docId_fkey" FOREIGN KEY ("docId") REFERENCES "QuoteTermsDoc"("id") ON DELETE CASCADE ON UPDATE CASCADE;

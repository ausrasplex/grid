-- AlterTable
ALTER TABLE "InvoiceSettings" ADD COLUMN     "filesLinkDaysAfterPaid" INTEGER DEFAULT 90,
ADD COLUMN     "removePhotoLocation" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "InvoiceAttachment" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "blockId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "groupName" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT,
    "kind" TEXT NOT NULL DEFAULT 'file',
    "sort" INTEGER NOT NULL DEFAULT 0,
    "fileId" TEXT,
    "fileName" TEXT,
    "mime" TEXT,
    "size" INTEGER,
    "locationRemoved" BOOLEAN NOT NULL DEFAULT false,
    "copiedAt" TIMESTAMP(3),
    "missing" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvoiceAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceFilesLink" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "tokenEnc" TEXT NOT NULL,
    "recipients" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "revokedAt" TIMESTAMP(3),
    "codeHash" TEXT,
    "codeSentTo" TEXT,
    "codeExpiresAt" TIMESTAMP(3),
    "codeAttempts" INTEGER NOT NULL DEFAULT 0,
    "cookieSecret" TEXT NOT NULL,
    "openCount" INTEGER NOT NULL DEFAULT 0,
    "lastOpenedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvoiceFilesLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceFilesLinkEvent" (
    "id" TEXT NOT NULL,
    "linkId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "note" TEXT,
    "ip" TEXT,
    "userAgent" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvoiceFilesLinkEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "InvoiceAttachment_invoiceId_sort_idx" ON "InvoiceAttachment"("invoiceId", "sort");

-- CreateIndex
CREATE INDEX "InvoiceAttachment_fileId_idx" ON "InvoiceAttachment"("fileId");

-- CreateIndex
CREATE UNIQUE INDEX "InvoiceAttachment_invoiceId_blockId_itemId_key" ON "InvoiceAttachment"("invoiceId", "blockId", "itemId");

-- CreateIndex
CREATE UNIQUE INDEX "InvoiceFilesLink_tokenHash_key" ON "InvoiceFilesLink"("tokenHash");

-- CreateIndex
CREATE INDEX "InvoiceFilesLink_invoiceId_idx" ON "InvoiceFilesLink"("invoiceId");

-- CreateIndex
CREATE INDEX "InvoiceFilesLinkEvent_linkId_at_idx" ON "InvoiceFilesLinkEvent"("linkId", "at");

-- AddForeignKey
ALTER TABLE "InvoiceAttachment" ADD CONSTRAINT "InvoiceAttachment_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceFilesLink" ADD CONSTRAINT "InvoiceFilesLink_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceFilesLinkEvent" ADD CONSTRAINT "InvoiceFilesLinkEvent_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "InvoiceFilesLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;

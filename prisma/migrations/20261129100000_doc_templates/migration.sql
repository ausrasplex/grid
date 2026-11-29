-- AlterTable
ALTER TABLE "Client" ADD COLUMN     "preferredTemplateId" TEXT;

-- AlterTable
ALTER TABLE "Quote" ADD COLUMN     "templateId" TEXT;

-- CreateTable
CREATE TABLE "DocTemplate" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "docType" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "starterKey" TEXT,
    "currentVersionId" TEXT,
    "draftContent" JSONB,
    "draftSettings" JSONB,
    "draftUpdatedAt" TIMESTAMP(3),
    "draftUpdatedById" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "DocTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocTemplateVersion" (
    "id" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "content" JSONB NOT NULL,
    "settings" JSONB,
    "note" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocTemplateVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RenderedDocument" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "docType" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "templateVersionId" TEXT,
    "fileId" TEXT,
    "format" TEXT NOT NULL DEFAULT 'pdf',
    "renderedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "renderedById" TEXT,

    CONSTRAINT "RenderedDocument_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DocTemplate_companyId_docType_idx" ON "DocTemplate"("companyId", "docType");

-- CreateIndex
CREATE UNIQUE INDEX "DocTemplate_companyId_docType_starterKey_key" ON "DocTemplate"("companyId", "docType", "starterKey");

-- CreateIndex
CREATE UNIQUE INDEX "DocTemplateVersion_templateId_number_key" ON "DocTemplateVersion"("templateId", "number");

-- CreateIndex
CREATE INDEX "RenderedDocument_companyId_docType_recordId_idx" ON "RenderedDocument"("companyId", "docType", "recordId");

-- AddForeignKey
ALTER TABLE "DocTemplateVersion" ADD CONSTRAINT "DocTemplateVersion_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "DocTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

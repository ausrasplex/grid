-- CreateEnum
CREATE TYPE "ReportStatus" AS ENUM ('DRAFT', 'ISSUED');

-- AlterTable
ALTER TABLE "ChecklistItem" ADD COLUMN     "sourceBlockId" TEXT,
ADD COLUMN     "sourceRef" TEXT;

-- CreateTable
CREATE TABLE "Report" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "reportDate" DATE NOT NULL,
    "preparedById" TEXT NOT NULL,
    "preparedByName" TEXT NOT NULL,
    "licenceId" TEXT,
    "status" "ReportStatus" NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 0,
    "issuedAt" TIMESTAMP(3),
    "issuedById" TEXT,
    "templateId" TEXT,
    "visibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,

    CONSTRAINT "Report_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReportSection" (
    "id" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReportSection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReportItem" (
    "id" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "titleId" TEXT,
    "severityId" TEXT,
    "severityName" TEXT,
    "severityColour" TEXT,
    "buildingId" TEXT,
    "levelId" TEXT,
    "room" TEXT,
    "notes" TEXT,
    "showPlanSpot" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReportItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReportItemPhoto" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "photoId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "ReportItemPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReportStandardRef" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "itemId" TEXT,
    "position" INTEGER NOT NULL,
    "standardId" TEXT,
    "bookTitle" TEXT,
    "code" TEXT NOT NULL,
    "version" TEXT,
    "clause" TEXT,
    "clauseHeading" TEXT,
    "note" TEXT,
    "sourceBlockId" TEXT,
    "sourceReference" TEXT,
    "extract" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReportStandardRef_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReportTitle" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "hiddenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReportTitle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReportSeverity" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "colour" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "hiddenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReportSeverity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReportStandard" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "version" TEXT NOT NULL DEFAULT '',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "hiddenAt" TIMESTAMP(3),
    "sourceBlockId" TEXT,
    "sourceReference" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReportStandard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReportSettings" (
    "companyId" TEXT NOT NULL,
    "addToChecklist" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReportSettings_pkey" PRIMARY KEY ("companyId")
);

-- CreateTable
CREATE TABLE "ReportQuote" (
    "id" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "quoteId" TEXT NOT NULL,
    "quoteNumber" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "how" TEXT NOT NULL,
    "itemIds" TEXT[],
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReportQuote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Report_companyId_projectId_idx" ON "Report"("companyId", "projectId");

-- CreateIndex
CREATE INDEX "Report_projectId_idx" ON "Report"("projectId");

-- CreateIndex
CREATE UNIQUE INDEX "Report_companyId_number_key" ON "Report"("companyId", "number");

-- CreateIndex
CREATE INDEX "ReportSection_reportId_position_idx" ON "ReportSection"("reportId", "position");

-- CreateIndex
CREATE INDEX "ReportSection_companyId_idx" ON "ReportSection"("companyId");

-- CreateIndex
CREATE INDEX "ReportItem_reportId_position_idx" ON "ReportItem"("reportId", "position");

-- CreateIndex
CREATE INDEX "ReportItemPhoto_photoId_idx" ON "ReportItemPhoto"("photoId");

-- CreateIndex
CREATE UNIQUE INDEX "ReportItemPhoto_itemId_photoId_key" ON "ReportItemPhoto"("itemId", "photoId");

-- CreateIndex
CREATE INDEX "ReportStandardRef_reportId_itemId_position_idx" ON "ReportStandardRef"("reportId", "itemId", "position");

-- CreateIndex
CREATE INDEX "ReportStandardRef_companyId_standardId_idx" ON "ReportStandardRef"("companyId", "standardId");

-- CreateIndex
CREATE INDEX "ReportTitle_companyId_sortOrder_idx" ON "ReportTitle"("companyId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "ReportTitle_companyId_name_key" ON "ReportTitle"("companyId", "name");

-- CreateIndex
CREATE INDEX "ReportSeverity_companyId_sortOrder_idx" ON "ReportSeverity"("companyId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "ReportSeverity_companyId_name_key" ON "ReportSeverity"("companyId", "name");

-- CreateIndex
CREATE INDEX "ReportStandard_companyId_sortOrder_idx" ON "ReportStandard"("companyId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "ReportStandard_companyId_code_version_key" ON "ReportStandard"("companyId", "code", "version");

-- CreateIndex
CREATE INDEX "ReportQuote_reportId_idx" ON "ReportQuote"("reportId");

-- CreateIndex
CREATE INDEX "ReportQuote_quoteId_idx" ON "ReportQuote"("quoteId");

-- CreateIndex
CREATE INDEX "ChecklistItem_sourceBlockId_sourceRef_idx" ON "ChecklistItem"("sourceBlockId", "sourceRef");

-- AddForeignKey
ALTER TABLE "ReportSection" ADD CONSTRAINT "ReportSection_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "Report"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportItem" ADD CONSTRAINT "ReportItem_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "Report"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportItemPhoto" ADD CONSTRAINT "ReportItemPhoto_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "ReportItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportStandardRef" ADD CONSTRAINT "ReportStandardRef_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "Report"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportStandardRef" ADD CONSTRAINT "ReportStandardRef_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "ReportItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportQuote" ADD CONSTRAINT "ReportQuote_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "Report"("id") ON DELETE CASCADE ON UPDATE CASCADE;

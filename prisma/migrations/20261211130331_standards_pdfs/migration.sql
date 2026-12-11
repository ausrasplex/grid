-- AlterTable
ALTER TABLE "StandardsBook" ADD COLUMN     "pdfFileId" TEXT,
ADD COLUMN     "pdfPageCount" INTEGER,
ADD COLUMN     "pdfReadAt" TIMESTAMP(3),
ADD COLUMN     "pdfStatus" TEXT;

-- AlterTable
ALTER TABLE "StandardsClause" ADD COLUMN     "pdfPage" INTEGER;

-- CreateTable
CREATE TABLE "StandardsPdfPage" (
    "id" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "page" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "search" tsvector,

    CONSTRAINT "StandardsPdfPage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StandardsPdfPage_search_idx" ON "StandardsPdfPage" USING GIN ("search");

-- CreateIndex
CREATE UNIQUE INDEX "StandardsPdfPage_bookId_page_key" ON "StandardsPdfPage"("bookId", "page");

-- AddForeignKey
ALTER TABLE "StandardsPdfPage" ADD CONSTRAINT "StandardsPdfPage_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "StandardsBook"("id") ON DELETE CASCADE ON UPDATE CASCADE;

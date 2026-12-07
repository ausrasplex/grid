-- CreateTable
CREATE TABLE "DownloadedFont" (
    "id" TEXT NOT NULL,
    "family" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "faces" JSONB NOT NULL,
    "bytes" INTEGER NOT NULL DEFAULT 0,
    "downloadedById" TEXT,
    "downloadedForCompanyId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DownloadedFont_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DownloadedFont_family_key" ON "DownloadedFont"("family");

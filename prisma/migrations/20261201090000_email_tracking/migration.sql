-- CreateTable
CREATE TABLE "SentEmail" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "blockId" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "projectId" TEXT,
    "kind" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "sentById" TEXT,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "links" JSONB NOT NULL DEFAULT '[]',
    "firstOpenedAt" TIMESTAMP(3),
    "lastOpenedAt" TIMESTAMP(3),
    "openCount" INTEGER NOT NULL DEFAULT 0,
    "firstLinkAt" TIMESTAMP(3),
    "lastLinkAt" TIMESTAMP(3),
    "linkCount" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SentEmail_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SentEmailView" (
    "id" TEXT NOT NULL,
    "emailId" TEXT NOT NULL,
    "how" TEXT NOT NULL,
    "linkIndex" INTEGER,
    "ip" TEXT,
    "userAgent" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SentEmailView_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SentEmail_token_key" ON "SentEmail"("token");

-- CreateIndex
CREATE INDEX "SentEmail_companyId_blockId_recordId_idx" ON "SentEmail"("companyId", "blockId", "recordId");

-- CreateIndex
CREATE INDEX "SentEmail_projectId_idx" ON "SentEmail"("projectId");

-- CreateIndex
CREATE INDEX "SentEmailView_emailId_at_idx" ON "SentEmailView"("emailId", "at");

-- AddForeignKey
ALTER TABLE "SentEmailView" ADD CONSTRAINT "SentEmailView_emailId_fkey" FOREIGN KEY ("emailId") REFERENCES "SentEmail"("id") ON DELETE CASCADE ON UPDATE CASCADE;

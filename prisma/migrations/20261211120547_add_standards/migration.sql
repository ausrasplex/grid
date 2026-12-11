-- CreateEnum
CREATE TYPE "StandardsClauseKind" AS ENUM ('CLAUSE', 'TABLE', 'FIGURE', 'APPENDIX');

-- CreateTable
CREATE TABLE "StandardsBook" (
    "id" TEXT NOT NULL,
    "companyId" TEXT,
    "ownerId" TEXT,
    "title" TEXT NOT NULL DEFAULT '',
    "code" TEXT NOT NULL,
    "version" TEXT NOT NULL DEFAULT '',
    "amendments" JSONB NOT NULL DEFAULT '[]',
    "supersededById" TEXT,
    "whereMyCopyIs" TEXT,
    "visibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StandardsBook_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StandardsBookShare" (
    "bookId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "sharedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StandardsBookShare_pkey" PRIMARY KEY ("bookId","companyId")
);

-- CreateTable
CREATE TABLE "StandardsClause" (
    "id" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "kind" "StandardsClauseKind" NOT NULL DEFAULT 'CLAUSE',
    "number" TEXT NOT NULL,
    "heading" TEXT NOT NULL DEFAULT '',
    "page" TEXT,
    "changedIn" TEXT,
    "sortKey" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StandardsClause_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StandardsNote" (
    "id" TEXT NOT NULL,
    "companyId" TEXT,
    "ownerId" TEXT,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "createdById" TEXT NOT NULL,
    "createdByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StandardsNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StandardsNoteLink" (
    "id" TEXT NOT NULL,
    "noteId" TEXT NOT NULL,
    "clauseId" TEXT,
    "bookId" TEXT,
    "bookTitle" TEXT NOT NULL DEFAULT '',
    "code" TEXT NOT NULL,
    "version" TEXT NOT NULL DEFAULT '',
    "kind" "StandardsClauseKind" NOT NULL DEFAULT 'CLAUSE',
    "number" TEXT NOT NULL,
    "heading" TEXT NOT NULL DEFAULT '',
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StandardsNoteLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StandardsJobEdition" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "bookId" TEXT,
    "bookTitle" TEXT NOT NULL DEFAULT '',
    "version" TEXT NOT NULL DEFAULT '',
    "setById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StandardsJobEdition_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StandardsBook_companyId_idx" ON "StandardsBook"("companyId");

-- CreateIndex
CREATE INDEX "StandardsBook_ownerId_idx" ON "StandardsBook"("ownerId");

-- CreateIndex
CREATE INDEX "StandardsBook_code_idx" ON "StandardsBook"("code");

-- CreateIndex
CREATE INDEX "StandardsBookShare_companyId_idx" ON "StandardsBookShare"("companyId");

-- CreateIndex
CREATE INDEX "StandardsClause_bookId_sortKey_idx" ON "StandardsClause"("bookId", "sortKey");

-- CreateIndex
CREATE UNIQUE INDEX "StandardsClause_bookId_kind_number_key" ON "StandardsClause"("bookId", "kind", "number");

-- CreateIndex
CREATE INDEX "StandardsNote_companyId_idx" ON "StandardsNote"("companyId");

-- CreateIndex
CREATE INDEX "StandardsNote_ownerId_idx" ON "StandardsNote"("ownerId");

-- CreateIndex
CREATE INDEX "StandardsNoteLink_clauseId_idx" ON "StandardsNoteLink"("clauseId");

-- CreateIndex
CREATE UNIQUE INDEX "StandardsNoteLink_noteId_clauseId_key" ON "StandardsNoteLink"("noteId", "clauseId");

-- CreateIndex
CREATE INDEX "StandardsJobEdition_companyId_idx" ON "StandardsJobEdition"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "StandardsJobEdition_projectId_code_key" ON "StandardsJobEdition"("projectId", "code");

-- AddForeignKey
ALTER TABLE "StandardsBook" ADD CONSTRAINT "StandardsBook_supersededById_fkey" FOREIGN KEY ("supersededById") REFERENCES "StandardsBook"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StandardsBookShare" ADD CONSTRAINT "StandardsBookShare_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "StandardsBook"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StandardsClause" ADD CONSTRAINT "StandardsClause_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "StandardsBook"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StandardsNoteLink" ADD CONSTRAINT "StandardsNoteLink_noteId_fkey" FOREIGN KEY ("noteId") REFERENCES "StandardsNote"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StandardsNoteLink" ADD CONSTRAINT "StandardsNoteLink_clauseId_fkey" FOREIGN KEY ("clauseId") REFERENCES "StandardsClause"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "SignatureAssignment" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "targetId" TEXT NOT NULL DEFAULT '',
    "use" TEXT NOT NULL DEFAULT 'default',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SignatureAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SignaturePerson" (
    "companyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "jobTitle" TEXT,
    "mobile" TEXT,
    "chosenTemplateId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SignaturePerson_pkey" PRIMARY KEY ("companyId","userId")
);

-- CreateTable
CREATE TABLE "SignatureSettings" (
    "companyId" TEXT NOT NULL,
    "membersEditDetails" BOOLEAN NOT NULL DEFAULT false,
    "departmentOrder" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SignatureSettings_pkey" PRIMARY KEY ("companyId")
);

-- CreateTable
CREATE TABLE "DrawnSignature" (
    "userId" TEXT NOT NULL,
    "png" BYTEA NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DrawnSignature_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE INDEX "SignatureAssignment_companyId_target_targetId_idx" ON "SignatureAssignment"("companyId", "target", "targetId");

-- CreateIndex
CREATE UNIQUE INDEX "SignatureAssignment_companyId_templateId_target_targetId_key" ON "SignatureAssignment"("companyId", "templateId", "target", "targetId");


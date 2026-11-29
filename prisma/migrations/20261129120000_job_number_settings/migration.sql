-- CreateTable
CREATE TABLE "JobNumberSettings" (
    "companyId" TEXT NOT NULL,
    "prefix" TEXT NOT NULL DEFAULT 'J-',
    "startAt" INTEGER NOT NULL DEFAULT 1001,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JobNumberSettings_pkey" PRIMARY KEY ("companyId")
);

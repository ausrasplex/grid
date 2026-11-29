-- CreateTable
CREATE TABLE "HomeWidgetPlacement" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "widgetKey" TEXT NOT NULL,
    "customTitle" TEXT,
    "position" INTEGER NOT NULL,
    "size" TEXT NOT NULL DEFAULT 'normal',
    "widgetSettings" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HomeWidgetPlacement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanyHomeDefaultPlacement" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "widgetKey" TEXT NOT NULL,
    "customTitle" TEXT,
    "position" INTEGER NOT NULL,
    "size" TEXT NOT NULL DEFAULT 'normal',
    "widgetSettings" JSONB NOT NULL DEFAULT '{}',
    "updatedByUserId" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyHomeDefaultPlacement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanyHomeWidgetSetting" (
    "companyId" TEXT NOT NULL,
    "widgetKey" TEXT NOT NULL,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "companyWidgetSettings" JSONB NOT NULL DEFAULT '{}',
    "updatedByUserId" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyHomeWidgetSetting_pkey" PRIMARY KEY ("companyId","widgetKey")
);

-- CreateIndex
CREATE INDEX "HomeWidgetPlacement_userId_companyId_idx" ON "HomeWidgetPlacement"("userId", "companyId");

-- CreateIndex
CREATE INDEX "HomeWidgetPlacement_companyId_idx" ON "HomeWidgetPlacement"("companyId");

-- CreateIndex
CREATE INDEX "CompanyHomeDefaultPlacement_companyId_idx" ON "CompanyHomeDefaultPlacement"("companyId");

-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('DRAFT', 'WAITING', 'SENT', 'PART_PAID', 'PAID', 'VOID');

-- CreateEnum
CREATE TYPE "InvoiceSendWith" AS ENUM ('GRID', 'XERO', 'GRID_COPY_XERO');

-- CreateEnum
CREATE TYPE "XeroState" AS ENUM ('NOT_CONNECTED', 'CONNECTED', 'NEEDS_RECONNECT');

-- CreateTable
CREATE TABLE "InvoiceSettings" (
    "companyId" TEXT NOT NULL,
    "prefix" TEXT NOT NULL DEFAULT 'INV-',
    "nextNumber" INTEGER NOT NULL DEFAULT 1,
    "dueDays" INTEGER NOT NULL DEFAULT 14,
    "draftOnComplete" BOOLEAN NOT NULL DEFAULT true,
    "documentTitle" TEXT NOT NULL DEFAULT 'Tax invoice',
    "paymentDetails" TEXT,
    "footerNote" TEXT,
    "sendWith" "InvoiceSendWith" NOT NULL DEFAULT 'GRID',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InvoiceSettings_pkey" PRIMARY KEY ("companyId")
);

-- CreateTable
CREATE TABLE "Invoice" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "number" TEXT,
    "title" TEXT NOT NULL,
    "projectId" TEXT,
    "quoteIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "clientId" TEXT,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'DRAFT',
    "sendWith" "InvoiceSendWith",
    "pricesIncludeTax" BOOLEAN NOT NULL DEFAULT false,
    "issueDate" TIMESTAMP(3),
    "dueDate" TIMESTAMP(3),
    "notes" TEXT,
    "internalNotes" TEXT,
    "snapshot" JSONB,
    "pdfFileId" TEXT,
    "totalCents" INTEGER NOT NULL DEFAULT 0,
    "paidCents" INTEGER NOT NULL DEFAULT 0,
    "approvedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "sentAt" TIMESTAMP(3),
    "sentTo" TEXT,
    "sendHow" TEXT,
    "sendMessage" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "redoOfId" TEXT,
    "autoMade" BOOLEAN NOT NULL DEFAULT false,
    "externalProvider" TEXT,
    "externalId" TEXT,
    "externalNumber" TEXT,
    "externalUrl" TEXT,
    "externalStatus" TEXT,
    "externalError" TEXT,
    "externalSyncedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceLine" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "sort" INTEGER NOT NULL,
    "section" TEXT,
    "description" TEXT NOT NULL,
    "qty" DECIMAL(12,3) NOT NULL,
    "unit" TEXT NOT NULL DEFAULT 'each',
    "unitPrice" DECIMAL(12,2) NOT NULL,
    "taxCodeId" TEXT,
    "taxLabel" TEXT NOT NULL DEFAULT '',
    "taxRate" DECIMAL(6,4) NOT NULL DEFAULT 0,

    CONSTRAINT "InvoiceLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoicePayment" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "paidOn" TIMESTAMP(3) NOT NULL,
    "method" TEXT,
    "reference" TEXT,
    "source" TEXT NOT NULL DEFAULT 'GRID',
    "externalId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvoicePayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceEvent" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "byUserId" TEXT,
    "note" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvoiceEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "XeroConnection" (
    "companyId" TEXT NOT NULL,
    "clientId" TEXT,
    "clientSecretEnc" TEXT,
    "webhookKeyEnc" TEXT,
    "state" "XeroState" NOT NULL DEFAULT 'NOT_CONNECTED',
    "tenantId" TEXT,
    "tenantName" TEXT,
    "connectionId" TEXT,
    "accessTokenEnc" TEXT,
    "refreshTokenEnc" TEXT,
    "accessExpiresAt" TIMESTAMP(3),
    "connectedAt" TIMESTAMP(3),
    "connectedById" TEXT,
    "lastError" TEXT,
    "lastErrorAt" TIMESTAMP(3),
    "lastSyncAt" TIMESTAMP(3),
    "salesAccountCode" TEXT NOT NULL DEFAULT '200',
    "taxTypes" JSONB NOT NULL DEFAULT '{}',
    "oauthState" TEXT,
    "oauthUserId" TEXT,
    "oauthStartedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "XeroConnection_pkey" PRIMARY KEY ("companyId")
);

-- CreateTable
CREATE TABLE "XeroContactLink" (
    "companyId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "XeroContactLink_pkey" PRIMARY KEY ("companyId","clientId")
);

-- CreateIndex
CREATE INDEX "Invoice_companyId_status_idx" ON "Invoice"("companyId", "status");

-- CreateIndex
CREATE INDEX "Invoice_companyId_projectId_idx" ON "Invoice"("companyId", "projectId");

-- CreateIndex
CREATE INDEX "Invoice_externalProvider_externalId_idx" ON "Invoice"("externalProvider", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_companyId_number_key" ON "Invoice"("companyId", "number");

-- CreateIndex
CREATE INDEX "InvoiceLine_invoiceId_sort_idx" ON "InvoiceLine"("invoiceId", "sort");

-- CreateIndex
CREATE INDEX "InvoicePayment_companyId_paidOn_idx" ON "InvoicePayment"("companyId", "paidOn");

-- CreateIndex
CREATE UNIQUE INDEX "InvoicePayment_invoiceId_externalId_key" ON "InvoicePayment"("invoiceId", "externalId");

-- CreateIndex
CREATE INDEX "InvoiceEvent_invoiceId_at_idx" ON "InvoiceEvent"("invoiceId", "at");

-- CreateIndex
CREATE INDEX "XeroConnection_tenantId_idx" ON "XeroConnection"("tenantId");

-- AddForeignKey
ALTER TABLE "InvoiceLine" ADD CONSTRAINT "InvoiceLine_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoicePayment" ADD CONSTRAINT "InvoicePayment_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceEvent" ADD CONSTRAINT "InvoiceEvent_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

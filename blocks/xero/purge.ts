// Deleting a business: its Xero connection and contact matches. (Invoices
// in Xero stay in Xero.)
import type { LevelUsage } from "@grid/core";
import { db } from "@grid/db";

export async function companyUsage(companyId: string): Promise<LevelUsage[]> {
  const connected = await db.xeroConnection.count({ where: { companyId, state: { not: "NOT_CONNECTED" } } });
  return [{ count: connected, one: "Xero connection", many: "Xero connections" }];
}

export async function purgeCompany(companyId: string): Promise<void> {
  await db.$transaction(async (tx) => {
    await tx.xeroContactLink.deleteMany({ where: { companyId } });
    await tx.xeroConnection.deleteMany({ where: { companyId } });
  });
}

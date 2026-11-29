// Kits are rows only (no files). They go with a deleted business. Quotes
// keep their own copy of a Kit's lines, so nothing else needs them.

import { db } from "@grid/db";

export async function companyUsage(companyId: string) {
  const count = await db.kit.count({ where: { companyId, deletedAt: null } });
  return count ? [{ count, one: "Kit", many: "Kits" }] : [];
}

export async function purgeCompany(companyId: string): Promise<void> {
  await db.kit.deleteMany({ where: { companyId } });
  await db.kitSettings.deleteMany({ where: { companyId } });
}

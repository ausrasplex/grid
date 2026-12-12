// Deleting a business (docs/roadmap.md "Deleting a business"): this business's branding and templates.
// companyUsage is shown before someone deletes it; purgeCompany runs in the
// storage clean-up once Recently deleted has run out. Files go afterwards
// (the clean-up removes every StoredFile of the business), so only rows here.

import { db } from "@grid/db";

export async function purgeCompany(companyId: string): Promise<void> {
  await db.docTheme.deleteMany({ where: { companyId } });
  // Versions go with their template (onDelete: Cascade).
  await db.docTemplate.deleteMany({ where: { companyId } });
  await db.renderedDocument.deleteMany({ where: { companyId } });
  // Who uses which signature design, and each member's signature details. Drawn signatures belong to the people, so they stay.
  await db.signatureAssignment.deleteMany({ where: { companyId } });
  await db.signaturePerson.deleteMany({ where: { companyId } });
  await db.signatureSettings.deleteMany({ where: { companyId } });
}

// Names are kept with capitals (decided Nov–Dec 2026, UI Tweaks):
//   title case ("switchboard upgrade" → "Switchboard Upgrade"): job names,
//     quote titles, draft invoice titles, visit labels, and site, building and level names;
//   capital first letters ("sam smith" → "Sam Smith"): people's names,
//     client and client business names, and the business's own name.
// New and changed names get it as they're saved; this brings names saved
// before then up to date when the server starts. Runs every start but only
// touches names that change, so after the first start it does nothing.
// (docs/visual-style.md "Job names", docs/quotations-block.md §1)
import "server-only";
import { capitalWords, capitalWordsOrNull, titleCase } from "@grid/core";
import { db } from "@grid/db";

/** Saves each row's name when the capitals change it. Says how many changed. */
async function tidy<Row extends { id: string }>(rows: Row[], fix: (row: Row) => Partial<Row> | null, save: (id: string, change: Partial<Row>) => Promise<unknown>): Promise<number> {
  let changed = 0;
  for (const row of rows) {
    const change = fix(row);
    if (!change) continue;
    await save(row.id, change);
    changed++;
  }
  return changed;
}

/** One name field: the change, or null when it's already right. */
const named = <Row extends { name: string }>(row: Row, capitals: (text: string) => string) => {
  const name = capitals(row.name);
  return name === row.name ? null : ({ name } as Partial<Row>);
};

export async function capitaliseJobNames(): Promise<number> {
  const counts = await Promise.all([
    tidy(await db.project.findMany({ select: { id: true, name: true } }), (row) => named(row, titleCase), (id, data) => db.project.update({ where: { id }, data })),
    tidy(
      await db.quote.findMany({ select: { id: true, title: true } }),
      (row) => (titleCase(row.title) === row.title ? null : { title: titleCase(row.title) }),
      (id, data) => db.quote.update({ where: { id }, data }),
    ),
    // Drafts only: an approved invoice's title is on the PDF the client already has.
    tidy(
      await db.invoice.findMany({ where: { status: "DRAFT" }, select: { id: true, title: true } }),
      (row) => (titleCase(row.title) === row.title ? null : { title: titleCase(row.title) }),
      (id, data) => db.invoice.update({ where: { id }, data }),
    ),
    tidy(
      await db.visit.findMany({ where: { label: { not: null } }, select: { id: true, label: true } }),
      (row) => (row.label && titleCase(row.label) !== row.label ? { label: titleCase(row.label) } : null),
      (id, data) => db.visit.update({ where: { id }, data }),
    ),
    tidy(await db.site.findMany({ select: { id: true, name: true } }), (row) => named(row, titleCase), (id, data) => db.site.update({ where: { id }, data })),
    tidy(await db.building.findMany({ select: { id: true, name: true } }), (row) => named(row, titleCase), (id, data) => db.building.update({ where: { id }, data })),
    tidy(await db.level.findMany({ select: { id: true, name: true } }), (row) => named(row, titleCase), (id, data) => db.level.update({ where: { id }, data })),
    tidy(await db.user.findMany({ select: { id: true, name: true } }), (row) => named(row, capitalWords), (id, data) => db.user.update({ where: { id }, data })),
    tidy(await db.company.findMany({ select: { id: true, name: true } }), (row) => named(row, capitalWords), (id, data) => db.company.update({ where: { id }, data })),
    tidy(
      await db.client.findMany({ select: { id: true, name: true, contactName: true } }),
      (row) => {
        const name = capitalWords(row.name);
        const contactName = capitalWordsOrNull(row.contactName);
        return name === row.name && contactName === row.contactName ? null : { name, contactName };
      },
      (id, data) => db.client.update({ where: { id }, data }),
    ),
    tidy(await db.clientBusiness.findMany({ select: { id: true, name: true } }), (row) => named(row, capitalWords), (id, data) => db.clientBusiness.update({ where: { id }, data })),
  ]);
  return counts.reduce((total, count) => total + count, 0);
}

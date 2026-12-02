// Job names are kept in title case (decided Dec 2026, UI Tweaks): "switchboard
// upgrade" is saved as "Switchboard Upgrade". New and renamed jobs get it in
// the projects service; this brings jobs named before then up to date when the
// server starts. Runs every start but only touches names that change, so after
// the first start it does nothing. (docs/visual-style.md "Job names")
import "server-only";
import { titleCase } from "@grid/core";
import { db } from "@grid/db";

export async function capitaliseJobNames(): Promise<number> {
  let changed = 0;
  for (const job of await db.project.findMany({ select: { id: true, name: true } })) {
    const name = titleCase(job.name);
    if (name === job.name) continue;
    await db.project.update({ where: { id: job.id }, data: { name } });
    changed++;
  }
  return changed;
}

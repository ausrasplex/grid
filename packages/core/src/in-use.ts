// What still uses something an Owner wants to delete (docs/recently-deleted.md
// "Only when nothing uses it"). Every Block with an `inUse` hook is asked,
// whether or not the business has it switched on: its rows are still there.

import { app } from "./app.ts";
import type { InUseQuery, LevelUsage, PlaceUsageQuery } from "./block.ts";
import type { RequestContext } from "./block.ts";
import { conflict, forbidden } from "./errors.ts";

/** Putting something back from Recently deleted: Admins only by default (docs/recently-deleted.md "Admins"). */
export const PUT_BACK_PERMISSION = "companies.deleted.manage";

/** Every Block's Put back calls this first. */
export function requirePutBack(ctx: RequestContext): void {
  if (!ctx.permissions.has(PUT_BACK_PERMISSION)) throw forbidden("Only an Admin can put things back from Recently deleted.");
}

export interface InUseLine extends LevelUsage {
  /** The Block that answered, so a caller can leave its own out. */
  blockId: string;
}

/** Every Block's answer, lines with nothing in them left out. */
export async function whatUses(query: InUseQuery, options: { skipBlocks?: string[] } = {}): Promise<InUseLine[]> {
  const lines: InUseLine[] = [];
  for (const block of app().registry.blocks) {
    if (!block.inUse || options.skipBlocks?.includes(block.id)) continue;
    const hook = await block.inUse();
    for (const line of await hook(query)) if (line.count > 0) lines.push({ ...line, blockId: block.id });
  }
  return lines;
}

/** "2 jobs, 1 quote and 3 photos". */
export function usageWords(lines: LevelUsage[]): string {
  const words = lines.filter((line) => line.count > 0).map((line) => `${line.count} ${line.count === 1 ? line.one : line.many}`);
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

/**
 * Refuse to delete while anything live still uses it:
 * "Smith Electrical still has 2 jobs and 1 quote. Delete those first."
 */
export async function refuseWhileUsed(query: Omit<InUseQuery, "includeDeleted">, name: string, options: { skipBlocks?: string[]; after?: string } = {}): Promise<void> {
  const lines = await whatUses({ ...query, includeDeleted: false }, options);
  if (!lines.length) return;
  throw conflict(`${name} still has ${usageWords(lines)}. ${options.after ?? "Delete those first, then try again."}`);
}

/** For the nightly clean-up: true when nothing at all points at it any more, Recently deleted included. */
export async function freeToRemove(query: Omit<InUseQuery, "includeDeleted">): Promise<boolean> {
  return (await whatUses({ ...query, includeDeleted: true })).length === 0;
}

/**
 * What's filed to a building or level, from every Block (docs/stage-2-projects.md
 * "Archiving and deleting buildings and levels"). Empty means never used.
 */
export async function whatIsFiledTo(query: PlaceUsageQuery): Promise<LevelUsage[]> {
  const lines: LevelUsage[] = [];
  for (const block of app().registry.blocks) {
    if (!block.placeUsage) continue;
    const hook = await block.placeUsage();
    for (const line of await hook(query)) if (line.count > 0) lines.push(line);
  }
  return lines;
}

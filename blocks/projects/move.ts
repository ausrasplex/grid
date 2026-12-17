// Moving a job to another floor (docs/stage-2-projects.md "Moving a job to
// another floor"). Everything at one place on the job (a floor, or a
// building with no floors) goes to another place on the same site: photos,
// notes, the drawing sheets that were ticked (with their pins, icons and
// markups), gear left there. Each Block moves its own through its
// `jobAreaMove` hook, all in one transaction, then the job's Covers swap.
//
// Also finds things left on places the job no longer covers, for the job
// page's "Outside current areas" card.

import { app, badRequest, forbidden, requireCompany, usageWords, type JobAreaMoveHook, type JobPlace, type JobPlaceSheet, type LevelUsage, type RequestContext } from "@grid/core";
import { audit, db, type Tx } from "@grid/db";
import { pickable } from "@grid/block-sites";
import { getProject, type JobView } from "./service";
import type { MoveAreaInput } from "./validation";
import { coverChanges, isFilingPlace, placeKey, placeName, samePlace } from "./places";

const MOD = "projects";

/** Every Block's move hook (asked whether the business has the Block on or not: its rows are still there). */
async function moveHooks(): Promise<{ blockId: string; hook: JobAreaMoveHook }[]> {
  const blocks = app().registry.blocks.filter((block) => block.jobAreaMove);
  return Promise.all(blocks.map(async (block) => ({ blockId: block.id, hook: await block.jobAreaMove!() })));
}

/** Is the place one of the job's work areas (its Covers, with whole buildings opened out to their floors)? */
function onJob(job: JobView, place: JobPlace): boolean {
  return job.areas.some((area) => samePlace(area, place));
}

export interface JobPlaceView {
  buildingId: string;
  levelId: string | null;
  /** "Level 3". */
  name: string;
  /** One of the job's work areas (false: outside its Covers, with things still on it). */
  onJob: boolean;
  /** What's there right now: ["14 photos", "2 plan sheets"]. Empty when nothing is. */
  things: string[];
  /** Drawing sheets there, to tick. */
  sheets: JobPlaceSheet[];
}

/** Words for each line that has something: "14 photos". */
function thingWords(lines: LevelUsage[]): string[] {
  return lines.filter((line) => line.count > 0).map((line) => `${line.count} ${line.count === 1 ? line.one : line.many}`);
}

/** What's at one place on a job, from every Block. */
async function whatsAt(hooks: { hook: JobAreaMoveHook }[], projectId: string, place: JobPlace) {
  const [counts, sheetLists] = await Promise.all([
    Promise.all(hooks.map(({ hook }) => hook.count(projectId, place))),
    Promise.all(hooks.map(({ hook }) => (hook.sheets ? hook.sheets(projectId, place) : Promise.resolve([])))),
  ]);
  return { things: thingWords(counts.flat()), sheets: sheetLists.flat() };
}

/**
 * The job's places for the move screen: each work area, then any place off
 * the job that still has things on it, each with what's there.
 */
export async function jobPlaces(ctx: RequestContext, projectId: string): Promise<{ places: JobPlaceView[] }> {
  requireCompany(ctx);
  const job = await getProject(ctx, projectId);
  const hooks = await moveHooks();
  const found = new Map<string, JobPlace>();
  for (const area of job.areas) found.set(placeKey(area), { buildingId: area.buildingId, levelId: area.levelId });
  const filed = (await Promise.all(hooks.map(({ hook }) => hook.places(projectId)))).flat();
  for (const place of filed) if (isFilingPlace(job.site, place) && !found.has(placeKey(place))) found.set(placeKey(place), place);

  const places = await Promise.all(
    [...found.values()].map(async (place) => {
      const { things, sheets } = await whatsAt(hooks, projectId, place);
      return { ...place, name: placeName(job.site, place) ?? "Unknown area", onJob: onJob(job, place), things, sheets };
    }),
  );
  // Off-job places only matter while something is still there (Recently deleted things aren't counted).
  return { places: places.filter((place) => place.onJob || place.things.length > 0 || place.sheets.length > 0) };
}

/** Places outside the job's Covers that still have things on them, for the job page's card. */
export async function outsideAreas(ctx: RequestContext, projectId: string): Promise<JobPlaceView[]> {
  const { places } = await jobPlaces(ctx, projectId);
  return places.filter((place) => !place.onJob);
}

/**
 * Moves everything at `from` to `to`, then swaps the job's Covers: `from`
 * comes off (unless the job covers its whole building) and `to` goes on
 * (unless it's already covered). The job's host only.
 */
export async function moveJobArea(ctx: RequestContext, projectId: string, input: MoveAreaInput) {
  const companyId = requireCompany(ctx);
  const job = await getProject(ctx, projectId);
  if (!job.isHost) throw forbidden("Only the company running this job can move it");
  if (job.archivedAt) throw badRequest("Restore the job before moving it");
  const from: JobPlace = { buildingId: input.from.buildingId, levelId: input.from.levelId ?? null };
  const to: JobPlace = { buildingId: input.to.buildingId, levelId: input.to.levelId ?? null };
  if (samePlace(from, to)) throw badRequest("Pick a different floor to move to");
  if (!isFilingPlace(job.site, from)) throw badRequest("That area isn't on this site");
  if (!isFilingPlace(job.site, to)) throw badRequest("Pick a floor to move to");
  // Not onto an archived building or floor, unless the job is already on it.
  if (!isFilingPlace({ ...job.site, buildings: pickable(job.site.buildings, job.covers) }, to)) throw badRequest("That floor is archived. Restore it on Buildings & levels first.");
  const fromName = placeName(job.site, from)!;
  const toName = placeName(job.site, to)!;
  const hooks = await moveHooks();

  return db.$transaction(async (tx) => {
    // Every Block moves its own. If one fails, nothing moves.
    const moved: LevelUsage[] = [];
    for (const { hook } of hooks) moved.push(...(await hook.move(tx, { projectId, from, to, sheetIds: input.sheetIds, names: { job: job.name, to: toName } })));

    // Where people last were on the job (and the site) follows it.
    await tx.userProjectLevel.updateMany({ where: { projectId, buildingId: from.buildingId, levelId: from.levelId }, data: { buildingId: to.buildingId, levelId: to.levelId } });

    const coversChanged = await swapCovers(tx, job, from, to);
    const words = usageWords(moved) || "nothing yet";

    // Every business on the job sees it in its Activity, since its things moved too.
    const companies = await tx.projectCompany.findMany({ where: { projectId, status: { in: ["ACTIVE", "COMPLETED"] } }, select: { companyId: true } });
    for (const company of companies) {
      await audit(tx, {
        blockId: MOD,
        actorId: ctx.userId,
        companyId: company.companyId,
        projectId,
        entityType: "Project",
        entityId: projectId,
        action: "moved_area",
        diff: { title: `${fromName} to ${toName}: ${words}`, from: fromName, to: toName, moved: words, coversChanged, byHost: company.companyId !== companyId ? true : undefined },
      });
    }
    return { id: projectId, moved: words, from: fromName, to: toName, fromStays: coverChanges(job.covers, from, to).fromStays };
  });
}

/** `from` off the job's Covers, `to` on (places.ts coverChanges). Returns whether anything changed. */
async function swapCovers(tx: Tx, job: JobView, from: JobPlace, to: JobPlace): Promise<boolean> {
  const changes = coverChanges(job.covers, from, to);
  if (changes.removeFrom) await tx.projectCover.deleteMany({ where: { projectId: job.id, buildingId: from.buildingId, levelId: from.levelId } });
  if (changes.addTo) await tx.projectCover.create({ data: { projectId: job.id, buildingId: to.buildingId, levelId: to.levelId } });
  return changes.removeFrom || changes.addTo;
}

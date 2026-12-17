// Archived buildings and levels (docs/stage-2-projects.md "Archiving and
// deleting buildings and levels"): kept on the site for old jobs, but left
// out of New job, Covers and the pickers. Safe for client components.

interface PlaceLevel {
  id: string;
  archivedAt?: Date | string | null;
}

interface PlaceBuilding<Level extends PlaceLevel> {
  id: string;
  archivedAt?: Date | string | null;
  levels: Level[];
}

/**
 * The buildings and levels that can be picked: archived ones left out,
 * unless `keep` (a job's own Covers) already has them, so a job never loses
 * a place it was on.
 */
export function pickable<Level extends PlaceLevel, Building extends PlaceBuilding<Level>>(buildings: Building[], keep: { buildingId: string; levelId?: string | null }[] = []): Building[] {
  return buildings
    .filter((building) => !building.archivedAt || keep.some((cover) => cover.buildingId === building.id))
    .map((building) => ({ ...building, levels: building.levels.filter((level) => !level.archivedAt || keep.some((cover) => cover.levelId === level.id)) }));
}

/** True for a house: one building of one level (archived ones don't count). */
export function isPlainSite(buildings: { id: string; kind: string; archivedAt?: Date | string | null; levels: PlaceLevel[] }[]): boolean {
  const live = pickable(buildings);
  return live.length === 1 && live[0]!.kind === "SINGLE";
}

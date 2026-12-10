// Places on a job's site, for moving a job to another floor (move.ts). Kept
// free of the database so it can be tested.

export interface Place {
  buildingId: string;
  levelId: string | null;
}

/** The parts of a site these need: its buildings and their floors. */
export interface PlaceSite {
  buildings: { id: string; name: string; kind: "MULTI" | "SINGLE"; levels: { id: string; label: string }[] }[];
}

export const placeKey = (place: Place) => `${place.buildingId}:${place.levelId ?? ""}`;
export const samePlace = (first: Place, second: Place) => first.buildingId === second.buildingId && (first.levelId ?? null) === (second.levelId ?? null);

/** "Level 3", or "Tower B · Level 3" on sites with more than one building; a building with no floors is just its name. Null if it's not on the site. */
export function placeName(site: PlaceSite, place: Place): string | null {
  const building = site.buildings.find((candidate) => candidate.id === place.buildingId);
  if (!building) return null;
  if (!place.levelId) return building.name;
  const level = building.levels.find((candidate) => candidate.id === place.levelId);
  if (!level) return null;
  return site.buildings.length > 1 ? `${building.name} · ${level.label}` : level.label;
}

/** A place things can be filed at: a floor of a building with floors, or a building with none. */
export function isFilingPlace(site: PlaceSite, place: Place): boolean {
  const building = site.buildings.find((candidate) => candidate.id === place.buildingId);
  if (!building) return false;
  if (place.levelId) return building.kind === "MULTI" && building.levels.some((level) => level.id === place.levelId);
  return building.kind === "SINGLE" || building.levels.length === 0;
}

/**
 * How a job's Covers change when it moves from one place to another:
 * `from` comes off when it's its own cover (a floor of a whole building the
 * job covers stays on), and `to` goes on unless it's already covered.
 */
export function coverChanges(covers: Place[], from: Place, to: Place): { removeFrom: boolean; addTo: boolean; fromStays: boolean } {
  const removeFrom = covers.some((cover) => samePlace(cover, from));
  const wholeBuilding = (place: Place) => !!place.levelId && covers.some((cover) => cover.buildingId === place.buildingId && !cover.levelId);
  const addTo = !covers.some((cover) => samePlace(cover, to)) && !wholeBuilding(to);
  return { removeFrom, addTo, fromStays: wholeBuilding(from) };
}

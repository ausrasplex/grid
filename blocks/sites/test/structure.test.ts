import { test } from "node:test";
import assert from "node:assert/strict";
import { isPlainSite, pickable } from "../structure.ts";

const archived = new Date("2026-12-01");
const buildings = [
  { id: "tower", kind: "MULTI", archivedAt: null, levels: [{ id: "level-2", archivedAt: null }, { id: "level-1", archivedAt: archived }] },
  { id: "shed", kind: "SINGLE", archivedAt: archived, levels: [] },
];

test("archived buildings and levels aren't offered", () => {
  const picked = pickable(buildings);
  assert.deepEqual(picked.map((building) => building.id), ["tower"]);
  assert.deepEqual(picked[0]!.levels.map((level) => level.id), ["level-2"]);
});

test("a job keeps archived places it's already on", () => {
  const picked = pickable(buildings, [{ buildingId: "shed", levelId: null }, { buildingId: "tower", levelId: "level-1" }]);
  assert.deepEqual(picked.map((building) => building.id), ["tower", "shed"]);
  assert.deepEqual(picked[0]!.levels.map((level) => level.id), ["level-2", "level-1"]);
});

test("a house with an archived granny flat is still a plain site", () => {
  assert.equal(isPlainSite([{ id: "house", kind: "SINGLE", archivedAt: null, levels: [] }, { id: "flat", kind: "SINGLE", archivedAt: archived, levels: [] }]), true);
  assert.equal(isPlainSite(buildings), false);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { coverChanges, isFilingPlace, placeName } from "../places.ts";

const tower = { id: "tower", name: "Tower B", kind: "MULTI" as const, levels: [{ id: "level3", label: "Level 3" }, { id: "level4", label: "Level 4" }] };
const shed = { id: "shed", name: "Shed", kind: "SINGLE" as const, levels: [] };
const oneBuilding = { buildings: [tower] };
const twoBuildings = { buildings: [tower, shed] };

test("place names: the floor, with its building when there's more than one", () => {
  assert.equal(placeName(oneBuilding, { buildingId: "tower", levelId: "level3" }), "Level 3");
  assert.equal(placeName(twoBuildings, { buildingId: "tower", levelId: "level3" }), "Tower B · Level 3");
  assert.equal(placeName(twoBuildings, { buildingId: "shed", levelId: null }), "Shed");
  assert.equal(placeName(twoBuildings, { buildingId: "tower", levelId: "gone" }), null);
});

test("things go on a floor, or a building with no floors", () => {
  assert.equal(isFilingPlace(twoBuildings, { buildingId: "tower", levelId: "level4" }), true);
  assert.equal(isFilingPlace(twoBuildings, { buildingId: "tower", levelId: null }), false);
  assert.equal(isFilingPlace(twoBuildings, { buildingId: "shed", levelId: null }), true);
  assert.equal(isFilingPlace(twoBuildings, { buildingId: "shed", levelId: "level3" }), false);
  assert.equal(isFilingPlace(twoBuildings, { buildingId: "elsewhere", levelId: null }), false);
});

test("moving the only floor: the old one comes off, the new one goes on", () => {
  const covers = [{ buildingId: "tower", levelId: "level3" }];
  assert.deepEqual(coverChanges(covers, covers[0]!, { buildingId: "tower", levelId: "level4" }), { removeFrom: true, addTo: true, fromStays: false });
});

test("moving onto a floor already on the job joins the two", () => {
  const covers = [{ buildingId: "tower", levelId: "level3" }, { buildingId: "tower", levelId: "level4" }];
  assert.deepEqual(coverChanges(covers, covers[0]!, covers[1]!), { removeFrom: true, addTo: false, fromStays: false });
});

test("a job covering the whole building keeps every floor on", () => {
  const covers = [{ buildingId: "tower", levelId: null }];
  assert.deepEqual(coverChanges(covers, { buildingId: "tower", levelId: "level3" }, { buildingId: "tower", levelId: "level4" }), { removeFrom: false, addTo: false, fromStays: true });
});

test("things left on a floor off the job move onto one of its floors", () => {
  const covers = [{ buildingId: "tower", levelId: "level4" }];
  assert.deepEqual(coverChanges(covers, { buildingId: "tower", levelId: "level3" }, covers[0]!), { removeFrom: false, addTo: false, fromStays: false });
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { splitFavourites } from "../favourites.ts";

test("Favourites go in their own group on top, and aren't repeated below", () => {
  const rows = [
    { id: "downlight", favourite: true },
    { id: "gpo", favourite: false },
    { id: "tps", favourite: true },
    { id: "switch" },
  ];
  const { favourites, others } = splitFavourites(rows);
  assert.deepEqual(
    favourites.map((row) => row.id),
    ["downlight", "tps"],
  );
  assert.deepEqual(
    others.map((row) => row.id),
    ["gpo", "switch"],
  );
});

test("no Favourites: everything is in the one list", () => {
  const { favourites, others } = splitFavourites([{ id: "gpo", favourite: false }]);
  assert.equal(favourites.length, 0);
  assert.equal(others.length, 1);
});

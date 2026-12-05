import { test } from "node:test";
import assert from "node:assert/strict";
import { isFavouriteItem, splitFavourites } from "../favourites.ts";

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

test("a material item follows the person's own star in Materials, labour keeps the price list's", () => {
  const mine = new Set(["material-downlight"]);
  // Starred in Materials by this person: a Favourite, whatever the old price list tick says.
  assert.equal(isFavouriteItem({ materialId: "material-downlight", favourite: false }, mine), true);
  // The price list's old star on a material item no longer counts.
  assert.equal(isFavouriteItem({ materialId: "material-gpo", favourite: true }, mine), false);
  // Labour: the price list's star, shared by the business.
  assert.equal(isFavouriteItem({ materialId: null, favourite: true }, mine), true);
  assert.equal(isFavouriteItem({ materialId: null, favourite: false }, mine), false);
});

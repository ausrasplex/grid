// Each person's own Favourite materials (docs/materials-block.md §7): how
// pickers split a list into the "Favourites" group and the rest. Plain code,
// shared by the server and the browser.

/** Favourites first (in the order given), then the rest. A row is in one group only. */
export function splitFavourites<T extends { favourite?: boolean }>(rows: T[]): { favourites: T[]; others: T[] } {
  return { favourites: rows.filter((row) => row.favourite), others: rows.filter((row) => !row.favourite) };
}

/**
 * Whether a price list item is one of this person's Favourites: a material
 * item when its material is starred in Materials (their own); any other item
 * (labour, set prices) when it's starred on the price list (the business's).
 */
export function isFavouriteItem(item: { materialId: string | null; favourite: boolean }, favouriteMaterialIds: Set<string>): boolean {
  return item.materialId ? favouriteMaterialIds.has(item.materialId) : item.favourite;
}

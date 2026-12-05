// Public API for blocks that depend on "materials" (quotes, handover).
export {
  listMaterials,
  favouriteMaterialIds,
  type MaterialListRow,
  getMaterial,
  materialsById,
  materialsForCompany,
  materialIdsMatching,
  requireMaterial,
  listBrands,
  brandsById,
  brandForName,
  setBrandLogo,
  canSeeBrandLogo,
  type BrandDetails,
  type MaterialRow,
  type BrandRow,
  type MaterialChangedEvent,
  materialCosts,
  type MaterialCostsChangedEvent,
} from "./service";
export { MATERIAL_TRADES, tradeName, tradeForCompany } from "./trades";
export { priceBookName, materialMeta } from "./words";
export { splitFavourites, isFavouriteItem } from "./favourites";
export { businessMarkups } from "./markup-settings";

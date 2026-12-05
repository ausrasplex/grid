// HTTP routes, mounted at /api/materials.
import type { Routes } from "@grid/core";
import * as svc from "./service";
import * as prices from "./prices";
import * as markups from "./markup-settings";
import { brandDetailsSchema, brandSchema, brandSupportSchema, bulkSchema, buyFromSchema, categorySchema, listQuery, markupSettingsSchema, materialSchema, sameQuery, supplierSchema } from "./validation";

const importing = async () => import("./import-service");

const queryParams = (request: { query: URLSearchParams }) => Object.fromEntries(request.query);

export const routes: Routes = {
  "GET /": { permission: "materials.view", handler: (ctx, request) => svc.listMaterials(ctx, listQuery.parse(queryParams(request))) },
  "POST /": { permission: "materials.manage", handler: (ctx, request) => svc.saveMaterial(ctx, null, materialSchema.parse(request.body)) },
  // How many match the list's filters (it shows the first 500), and changing many at once.
  "GET /count": { permission: "materials.view", handler: (ctx, request) => svc.countMaterials(ctx, listQuery.parse(queryParams(request))) },
  "POST /bulk": { permission: "materials.manage", handler: (ctx, request) => prices.bulkChange(ctx, bulkSchema.parse(request.body)) },
  "GET /suggestions": { permission: "materials.view", handler: (ctx) => svc.suggestions(ctx) },
  // A material that looks the same (warned about, not blocked).
  "GET /same": { permission: "materials.view", handler: (ctx, request) => svc.sameMaterial(ctx, sameQuery.parse(queryParams(request))) },
  "GET /brands": { permission: "materials.view", handler: (ctx) => svc.listBrands(ctx) },
  "POST /brands": { permission: "materials.manage", handler: (ctx, request) => svc.saveBrand(ctx, null, brandSchema.parse(request.body)) },
  "PUT /brands/:id": { permission: "materials.manage", handler: (ctx, request) => svc.saveBrand(ctx, request.params.id!, brandSchema.parse(request.body)) },
  "PUT /brands/:id/support": { permission: "materials.manage", handler: (ctx, request) => svc.saveBrandSupport(ctx, request.params.id!, brandSupportSchema.parse(request.body)) },
  // Settings › Brands: the name and the maker's details together.
  "POST /brands/details": { permission: "materials.manage", handler: (ctx, request) => svc.saveBrandDetails(ctx, null, brandDetailsSchema.parse(request.body)) },
  "PUT /brands/:id/details": { permission: "materials.manage", handler: (ctx, request) => svc.saveBrandDetails(ctx, request.params.id!, brandDetailsSchema.parse(request.body)) },
  "DELETE /brands/:id": { permission: "materials.manage", handler: (ctx, request) => svc.deleteBrand(ctx, request.params.id!) },
  // Markups: business, per category and the order (docs/materials-block.md §8).
  "GET /markups": { permission: "materials.markups.manage", handler: (ctx) => markups.getMarkupSettings(ctx) },
  "PUT /markups": { permission: "materials.markups.manage", handler: (ctx, request) => markups.saveMarkupSettings(ctx, markupSettingsSchema.parse(request.body)) },
  // Categories (docs/materials-block.md §6).
  "GET /categories": { permission: "materials.view", handler: (ctx) => prices.listCategories(ctx) },
  "POST /categories": { permission: "materials.manage", handler: (ctx, request) => prices.saveCategory(ctx, null, categorySchema.parse(request.body)) },
  "PUT /categories/:id": { permission: "materials.manage", handler: (ctx, request) => prices.saveCategory(ctx, request.params.id!, categorySchema.parse(request.body)) },
  "DELETE /categories/:id": { permission: "materials.manage", handler: (ctx, request) => prices.deleteCategory(ctx, request.params.id!) },
  // Suppliers and their price lists.
  "GET /suppliers": { permission: "materials.costs.view", handler: (ctx) => prices.listSuppliers(ctx) },
  "POST /suppliers": { permission: "materials.import", handler: (ctx, request) => prices.saveSupplier(ctx, null, supplierSchema.parse(request.body)) },
  "PUT /suppliers/:id": { permission: "materials.import", handler: (ctx, request) => prices.saveSupplier(ctx, request.params.id!, supplierSchema.parse(request.body)) },
  "DELETE /suppliers/:id": { permission: "materials.import", handler: (ctx, request) => prices.deleteSupplier(ctx, request.params.id!) },
  "POST /import/preview": { permission: "materials.import", handler: async (ctx, request) => { const service = await importing(); return service.previewImport(ctx, service.importSchema.parse(request.body)); } },
  "POST /import": { permission: "materials.import", handler: async (ctx, request) => { const service = await importing(); return service.applyImport(ctx, service.importSchema.parse(request.body)); } },
  "GET /:id/prices": { permission: "materials.costs.view", handler: (ctx, request) => prices.materialPrices(ctx, request.params.id!) },
  "PUT /:id/buy-from": { permission: "materials.import", handler: (ctx, request) => prices.setBuyFrom(ctx, request.params.id!, buyFromSchema.parse(request.body).supplierId) },
  // The person's own Favourites: anyone who can see Materials stars for themselves.
  "PUT /:id/favourite": { permission: "materials.view", handler: (ctx, request) => svc.setFavourite(ctx, request.params.id!, true) },
  "DELETE /:id/favourite": { permission: "materials.view", handler: (ctx, request) => svc.setFavourite(ctx, request.params.id!, false) },
  "GET /:id": { permission: "materials.view", handler: (ctx, request) => svc.materialPage(ctx, request.params.id!) },
  "PUT /:id": { permission: "materials.manage", handler: (ctx, request) => svc.saveMaterial(ctx, request.params.id!, materialSchema.parse(request.body)) },
  "DELETE /:id": { permission: "materials.manage", handler: (ctx, request) => svc.deleteMaterial(ctx, request.params.id!) },
};

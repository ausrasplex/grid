// Materials pages (docs/materials-block.md §1).
//   /materials        the list: search, trades, brands, add (Settings › Materials)
//   /materials/<id>   one material: its picture and details, and the rest of its family
//   /brands           Settings › Brands (shown at /brands, drawn here at /materials/brands)
//   /materials/categories, /materials/suppliers, /materials/import   §6: categories, suppliers, a price list's import
//   /materials/markups   §8: the business markup, category markups and the order

import { can, notFound, type RequestContext } from "@grid/core";
import { Alert, List, PageHeader, Section, Stack, type BlockPages, rowLines } from "@grid/ui";
import { canSeeCosts, defaultTrade, listBrands, listMaterials, materialPage } from "../service";
import { listCategories, listSuppliers, materialPrices } from "../prices";
import { getMarkupSettings } from "../markup-settings";
import { MarkupSettings } from "./MarkupSettings";
import { formatCost } from "../words";
import { CategoriesPage, MaterialPricesSection, SuppliersPage } from "./Prices";
import { ImportPriceList } from "./ImportPriceList";
import { tradeName } from "../trades";
import { materialMeta } from "../words";
import { FavouriteStar } from "./Favourites";
import { MaterialActions } from "./MaterialActions";
import { BrandsPage } from "./Brands";
import { Materials } from "./Materials";
import { MaterialPicture, photoUrl } from "./shared";

export const pages: BlockPages = {
  "": async ({ ctx, params: [first] }) => {
    if (!can(ctx, "materials.view")) throw notFound("Page not found");
    if (first === "categories") return <CategoriesPage initial={await listCategories(ctx)} canManage={can(ctx, "materials.manage")} />;
    if (first === "suppliers") {
      if (!can(ctx, "materials.costs.view")) throw notFound("Page not found");
      return <SuppliersPage initial={await listSuppliers(ctx)} canImport={can(ctx, "materials.import")} />;
    }
    if (first === "markups") {
      if (!can(ctx, "materials.markups.manage")) throw notFound("Page not found");
      return <MarkupSettings initial={await getMarkupSettings(ctx)} />;
    }
    if (first === "import") {
      if (!can(ctx, "materials.import")) throw notFound("Page not found");
      const [suppliers, trade] = await Promise.all([listSuppliers(ctx), defaultTrade(ctx)]);
      return <ImportPriceList suppliers={suppliers} defaultTrade={trade} />;
    }
    if (first) return <MaterialPage ctx={ctx} materialId={first} />;
    const showSuppliers = canSeeCosts(ctx);
    const [materials, brands, categories, suppliers] = await Promise.all([listMaterials(ctx), listBrands(ctx), listCategories(ctx), showSuppliers ? listSuppliers(ctx) : []]);
    return (
      <Materials
        initial={materials}
        initialBrands={brands}
        categories={categories}
        suppliers={suppliers.map((supplier) => ({ id: supplier.id, name: supplier.name }))}
        canManage={can(ctx, "materials.manage")}
        canImport={can(ctx, "materials.import")}
        canSeeCosts={canSeeCosts(ctx)}
        canSetMarkups={can(ctx, "materials.markups.manage")}
      />
    );
  },
  brands: async ({ ctx, params }) => {
    if (!can(ctx, "materials.view") || params.length) throw notFound("Page not found");
    return <BrandsPage initial={await listBrands(ctx)} canManage={can(ctx, "materials.manage")} />;
  },
};

async function MaterialPage({ ctx, materialId }: { ctx: RequestContext; materialId: string }) {
  const { material, family } = await materialPage(ctx, materialId);
  const prices = canSeeCosts(ctx) ? await materialPrices(ctx, materialId) : null;
  const details: { label: string; value: string | null; href?: string }[] = [
    { label: "Item type", value: material.itemType },
    { label: "Brand", value: material.brand },
    { label: "Model", value: material.model },
    { label: "Colour / finish", value: material.finish },
    { label: "Size", value: material.size },
    { label: "Category", value: material.category },
    { label: "Your cost", value: material.cost == null ? null : `${formatCost(material.cost)} ${material.unit === "each" ? "each" : `per ${material.unit}`} ex GST${material.supplier ? `, from ${material.supplier}` : ""}` },
    { label: "Unit", value: material.cost == null && material.unit !== "each" ? material.unit : null },
    { label: "Barcode", value: material.barcode },
    { label: "Family", value: material.family },
    { label: "Trade", value: tradeName(material.trade) },
    { label: "Link", value: material.link, href: material.link ?? undefined },
    { label: "Notes", value: material.notes },
  ];

  return (
    <>
      <PageHeader
        title={material.name}
        meta={[material.itemType, materialMeta(material)].filter(Boolean).join(" · ") || undefined}
        actions={
          material.removed ? undefined : (
            <span className="flex items-center gap-1">
              <FavouriteStar materialId={material.id} favourite={material.favourite} />
              {can(ctx, "materials.manage") && <MaterialActions material={material} />}
            </span>
          )
        }
      />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <Stack>
          {material.removed && <Alert variant="notice" heading="Removed">This material was taken off the list. Price list items and jobs that use it keep it.</Alert>}
          <Section title="Details" flush>
            <dl className={rowLines}>
              {details
                .filter((detail) => detail.value)
                .map((detail) => (
                  <div key={detail.label} className="flex flex-col gap-1 px-4 py-3.5 sm:flex-row sm:gap-6 sm:px-5">
                    <dt className="shrink-0 text-sm text-muted-foreground sm:w-36">{detail.label}</dt>
                    <dd className="min-w-0 font-medium break-words whitespace-pre-line">
                      {detail.href ? (
                        <a href={detail.href} target="_blank" rel="noreferrer" className="text-primary underline-offset-4 hover:underline">
                          {detail.value}
                        </a>
                      ) : (
                        detail.value
                      )}
                    </dd>
                  </div>
                ))}
            </dl>
          </Section>
          {prices && <MaterialPricesSection materialId={material.id} initial={prices} canChoose={!material.removed && can(ctx, "materials.import")} />}
          {material.family && (
            <Section title="Other finishes" description={`The rest of the ${material.family} family.`} flush>
              {family.length === 0 ? (
                <p className="px-4 pb-4 text-muted-foreground sm:px-5">None yet. Give another material the family &ldquo;{material.family}&rdquo; to link it here.</p>
              ) : (
                <List>
                  {family.map((other) => (
                    <li key={other.id}>
                      <a href={`/materials/${other.id}`} className="flex min-h-touch-lg items-center gap-3 px-4 py-2.5 hover:bg-hover active:bg-hover sm:px-5">
                        <MaterialPicture material={other} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">{other.finish ?? other.name}</span>
                          <span className="block truncate text-sm text-muted-foreground">{materialMeta({ ...other, finish: null }) || other.name}</span>
                        </span>
                      </a>
                    </li>
                  ))}
                </List>
              )}
            </Section>
          )}
        </Stack>
        <Stack>
          <Section title="Picture" flush>
            <div className="px-4 pb-4 sm:px-5">
              {material.photoFileId ? (
                <img src={photoUrl(material.photoFileId)} alt={material.name} className="w-full rounded-lg object-contain" />
              ) : material.swatch ? (
                // The business's own colour, shown as is.
                <div className="flex items-center gap-3">
                  <span aria-hidden className="block size-24 rounded-lg" style={{ backgroundColor: material.swatch }} />
                  <span className="font-mono text-muted-foreground">{material.swatch}</span>
                </div>
              ) : (
                <p className="text-muted-foreground">No photo yet.</p>
              )}
            </div>
          </Section>
        </Stack>
      </div>
    </>
  );
}

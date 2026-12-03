"use client";

// Settings › Materials: the things the business installs (docs/materials-block.md §1).
import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { ActionButton, EmptyState, List, PageHeader, Scroller, SearchInput, Section, Stack, api, cn } from "@grid/ui";
import { MATERIAL_TRADES, tradeName } from "../trades";
import { materialMeta } from "../words";
import { BrandChips, type BrandFilter } from "./Brands";
import { MaterialSheet } from "./MaterialSheet";
import { MaterialPicture, formatCost, type BrandJson, type CategoryJson, type MaterialJson } from "./shared";

const chipClass = (on: boolean) =>
  cn(
    "flex h-touch shrink-0 items-center rounded-full px-4 text-sm font-semibold whitespace-nowrap transition-colors",
    on ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground",
  );

export function Materials({
  initial,
  initialBrands,
  categories,
  canManage,
  canImport,
  canSeeCosts,
}: {
  initial: MaterialJson[];
  initialBrands: BrandJson[];
  categories: CategoryJson[];
  canManage: boolean;
  canImport: boolean;
  canSeeCosts: boolean;
}) {
  const [rows, setRows] = useState(initial);
  const [query, setQuery] = useState("");
  const brands = initialBrands;
  const [brand, setBrand] = useState<BrandFilter>("ALL");
  const [trade, setTrade] = useState("ALL");
  /** A top category, and maybe one of its subcategories. */
  const [topCategory, setTopCategory] = useState("ALL");
  const [subCategory, setSubCategory] = useState("ALL");
  const category = subCategory !== "ALL" ? subCategory : topCategory;
  // From Categories: /materials?category=<id> opens on that category.
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("category");
    const found = wanted ? categories.find((entry) => entry.id === wanted) : null;
    if (!found) return;
    setTopCategory(found.parentId ?? found.id);
    setSubCategory(found.parentId ? found.id : "ALL");
  }, [categories]);
  const [adding, setAdding] = useState<Partial<MaterialJson> | null>(null);

  const load = async () => {
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (brand !== "ALL") params.set("brand", brand);
    if (category !== "ALL") params.set("category", category);
    setRows(await api<MaterialJson[]>(`/materials?${params}`));
  };
  useEffect(() => {
    const timer = setTimeout(() => void load().catch(() => {}), 200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, brand, category]);

  // Only the trades that have materials get a chip.
  const trades = useMemo(() => MATERIAL_TRADES.filter((entry) => rows.some((row) => row.trade === entry.id)), [rows]);
  const shown = trade === "ALL" ? rows : rows.filter((row) => row.trade === trade);
  const filtered = !!query || brand !== "ALL" || trade !== "ALL" || category !== "ALL";
  const tops = categories.filter((entry) => !entry.parentId);
  const subs = categories.filter((entry) => entry.parentId && entry.parentId === topCategory);

  return (
    <>
      <PageHeader
        title="Materials"
        subtitle="The things you install, kept once with their photo, brand, category and what they cost you. Quotes add your markup; handover sheets list them per room."
        meta={`${rows.length === 500 ? "First 500" : rows.length} ${rows.length === 1 ? "material" : "materials"}${rows.length === 500 ? ": search or pick a category to narrow it down" : ""}`}
        actions={canManage && <ActionButton icon={<Plus />} label="Add material" onClick={() => setAdding({ name: query.trim() })} />}
      />
      <Stack>
        <SearchInput label="Search materials" placeholder="Name, brand, model, category or supplier's code" value={query} onChange={(event) => setQuery(event.target.value)} />
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
          <a href="/materials/categories" className="flex min-h-touch items-center font-semibold text-primary">
            Categories
          </a>
          {canSeeCosts && (
            <a href="/materials/suppliers" className="flex min-h-touch items-center font-semibold text-primary">
              Suppliers & price lists
            </a>
          )}
          {canImport && (
            <a href="/materials/import" className="flex min-h-touch items-center font-semibold text-primary">
              Import a price list
            </a>
          )}
        </div>
        {tops.length > 0 && (
          <Scroller axis="x" className="flex gap-2" role="group" aria-label="Filter by category">
            {[{ id: "ALL", name: "All categories" }, ...tops, { id: "none", name: "No category" }].map((chip) => (
              <button
                key={chip.id}
                type="button"
                aria-pressed={chip.id === topCategory}
                onClick={() => {
                  setTopCategory(chip.id);
                  setSubCategory("ALL");
                }}
                className={chipClass(chip.id === topCategory)}
              >
                {chip.name}
              </button>
            ))}
          </Scroller>
        )}
        {subs.length > 0 && (
          <Scroller axis="x" className="flex gap-2" role="group" aria-label="Filter by subcategory">
            {[{ id: "ALL", name: "All of them" }, ...subs].map((chip) => (
              <button key={chip.id} type="button" aria-pressed={chip.id === subCategory} onClick={() => setSubCategory(chip.id)} className={chipClass(chip.id === subCategory)}>
                {chip.name}
              </button>
            ))}
          </Scroller>
        )}
        {trades.length > 1 && (
          <Scroller axis="x" className="flex gap-2" role="group" aria-label="Filter by trade">
            {[{ id: "ALL", name: "All trades" }, ...trades].map((chip) => (
              <button
                key={chip.id}
                type="button"
                aria-pressed={chip.id === trade}
                onClick={() => setTrade(chip.id)}
                className={chipClass(chip.id === trade)}
              >
                {chip.name}
              </button>
            ))}
          </Scroller>
        )}
        <BrandChips brands={brands} value={brand} onChange={setBrand} manageHref={canManage ? "/brands" : undefined} />
        <Section flush>
          {shown.length === 0 ? (
            <EmptyState title={filtered ? "Nothing matches" : "No materials yet"}>
              {!filtered && canManage && "Add the things you install most: a photo, the brand, the model and the finish. Or import a supplier's price list to bring in everything at once."}
            </EmptyState>
          ) : (
            <List>
              {shown.map((row) => (
                <li key={row.id}>
                  <a href={`/materials/${row.id}`} className="flex min-h-touch-lg items-center gap-3 px-4 py-2.5 hover:bg-hover active:bg-hover sm:px-5">
                    <MaterialPicture material={row} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{row.name}</span>
                      <span className="block truncate text-sm text-muted-foreground">
                        {[row.itemType, materialMeta(row), category === "ALL" ? row.category : null, trades.length > 1 ? tradeName(row.trade) : null].filter(Boolean).join(" · ") || "No details yet"}
                      </span>
                    </span>
                    {row.cost != null && (
                      <span className="shrink-0 text-right">
                        <span className="block font-semibold tabular-nums">{formatCost(row.cost)}</span>
                        <span className="block text-xs text-muted-foreground">{row.unit === "each" ? "each" : `per ${row.unit}`}</span>
                      </span>
                    )}
                  </a>
                </li>
              ))}
            </List>
          )}
        </Section>
      </Stack>
      {adding && (
        <MaterialSheet
          material={adding}
          onClose={() => setAdding(null)}
          onSaved={(saved) => {
            setAdding(null);
            window.location.href = `/materials/${saved.id}`;
          }}
          onOpen={(existing) => (window.location.href = `/materials/${existing.id}`)}
        />
      )}
    </>
  );
}

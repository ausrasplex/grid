"use client";

// Settings › Materials: the things the business installs (docs/materials-block.md §1).
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { CheckSquare, Plus, SlidersHorizontal, Star, X } from "lucide-react";
import { ActionButton, Button, Checkbox, EmptyState, List, PageHeader, Scroller, SearchInput, Section, Sheet, SheetContent, Stack, api, cn } from "@grid/ui";
import { MATERIAL_TRADES, tradeName } from "../trades";
import { materialMeta } from "../words";
import { BrandChips, type BrandFilter } from "./Brands";
import { MaterialSheet } from "./MaterialSheet";
import { BulkSheet, type BulkTarget } from "./BulkSheet";
import { FavouriteStar } from "./Favourites";
import { MaterialPicture, formatCost, type BrandJson, type CategoryJson, type MaterialJson } from "./shared";

const chipClass = (on: boolean) =>
  cn(
    "flex h-touch shrink-0 items-center rounded-full px-4 text-sm font-semibold whitespace-nowrap transition-colors",
    on ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground",
  );

export function Materials({
  initial,
  initialBrands,
  categories: initialCategories,
  suppliers,
  canManage,
  canImport,
  canSeeCosts,
  canSetMarkups = false,
}: {
  initial: MaterialJson[];
  initialBrands: BrandJson[];
  categories: CategoryJson[];
  /** The wholesalers, for people who can see costs (else none). */
  suppliers: { id: string; name: string }[];
  canManage: boolean;
  canImport: boolean;
  canSeeCosts: boolean;
  /** Settings › Materials › Markups (docs/materials-block.md §8). */
  canSetMarkups?: boolean;
}) {
  const [rows, setRows] = useState(initial);
  const [query, setQuery] = useState("");
  const [brands, setBrands] = useState(initialBrands);
  const [categories, setCategories] = useState(initialCategories);
  const [startsWith, setStartsWith] = useState(false);
  /** How many match (the list shows the first 500). */
  const [matching, setMatching] = useState<number | null>(null);
  /** Select mode: the ticked materials, or every one that matches. */
  const [selecting, setSelecting] = useState(false);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [allMatching, setAllMatching] = useState(false);
  const [bulk, setBulk] = useState<BulkTarget | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [brand, setBrand] = useState<BrandFilter>("ALL");
  const [trade, setTrade] = useState("ALL");
  /** A top category, and maybe one of its subcategories. */
  const [topCategory, setTopCategory] = useState("ALL");
  const [subCategory, setSubCategory] = useState("ALL");
  const category = subCategory !== "ALL" ? subCategory : topCategory;
  /** A supplier: only the materials on their price list. */
  const [supplier, setSupplier] = useState("ALL");
  /** Just the person's own Favourites (docs/materials-block.md §7). */
  const [favouritesOnly, setFavouritesOnly] = useState(false);
  const supplierName = suppliers.find((entry) => entry.id === supplier)?.name;
  // From Suppliers: /materials?supplier=<id> opens on that supplier.
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("supplier");
    if (wanted && suppliers.some((entry) => entry.id === wanted)) setSupplier(wanted);
  }, [suppliers]);
  // From Categories: /materials?category=<id> opens on that category.
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("category");
    const found = wanted ? categories.find((entry) => entry.id === wanted) : null;
    if (!found) return;
    setTopCategory(found.parentId ?? found.id);
    setSubCategory(found.parentId ? found.id : "ALL");
  }, [categories]);
  const [adding, setAdding] = useState<Partial<MaterialJson> | null>(null);
  /** The Filters sheet: supplier, category, trade and brand. */
  const [filtersOpen, setFiltersOpen] = useState(false);

  /** The list's filters, as the API takes them (the list, its count and "all that match"). */
  const filter = useMemo(() => {
    const values: Record<string, string> = {};
    if (query.trim()) values.q = query.trim();
    if (query.trim() && startsWith) values.starts = "1";
    if (brand !== "ALL") values.brand = brand;
    if (category !== "ALL") values.category = category;
    if (trade !== "ALL") values.trade = trade;
    if (supplier !== "ALL") values.supplier = supplier;
    if (favouritesOnly) values.favourites = "only";
    return values;
  }, [query, startsWith, brand, category, trade, supplier, favouritesOnly]);

  const load = async () => {
    const params = new URLSearchParams(filter);
    const [list, count] = await Promise.all([api<MaterialJson[]>(`/materials?${params}`), api<{ count: number }>(`/materials/count?${params}`)]);
    setRows(list);
    setMatching(count.count);
  };
  useEffect(() => {
    // New filters: a new selection.
    setTicked(new Set());
    setAllMatching(false);
    const timer = setTimeout(() => void load().catch(() => {}), 200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);

  const tick = (id: string) => {
    setAllMatching(false);
    setTicked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const tickedCount = allMatching ? (matching ?? 0) : ticked.size;
  const stopSelecting = () => {
    setSelecting(false);
    setTicked(new Set());
    setAllMatching(false);
  };

  // Only the trades that have materials get a chip (the picked one stays).
  const trades = useMemo(() => MATERIAL_TRADES.filter((entry) => entry.id === trade || rows.some((row) => row.trade === entry.id)), [rows, trade]);
  const shown = rows;
  const filtered = !!query || brand !== "ALL" || trade !== "ALL" || category !== "ALL" || supplier !== "ALL" || favouritesOnly;
  const tops = categories.filter((entry) => !entry.parentId);
  const subs = categories.filter((entry) => entry.parentId && entry.parentId === topCategory);

  /** The filters that are on, each with a way to take it off (search isn't one: it has its own box). */
  const activeFilters: { key: string; label: string; clear: () => void }[] = [];
  if (favouritesOnly) activeFilters.push({ key: "favourites", label: "My favourites", clear: () => setFavouritesOnly(false) });
  if (supplierName) activeFilters.push({ key: "supplier", label: supplierName, clear: () => setSupplier("ALL") });
  if (topCategory !== "ALL") {
    const topName = topCategory === "none" ? "No category" : (categories.find((entry) => entry.id === topCategory)?.name ?? "Category");
    const subName = subCategory !== "ALL" ? categories.find((entry) => entry.id === subCategory)?.name : undefined;
    activeFilters.push({
      key: "category",
      label: subName ? `${topName} › ${subName}` : topName,
      clear: () => {
        setTopCategory("ALL");
        setSubCategory("ALL");
      },
    });
  }
  if (trade !== "ALL") activeFilters.push({ key: "trade", label: tradeName(trade), clear: () => setTrade("ALL") });
  if (brand !== "ALL") activeFilters.push({ key: "brand", label: brand === "none" ? "No brand" : (brands.find((entry) => entry.id === brand)?.name ?? "Brand"), clear: () => setBrand("ALL") });
  const clearFilters = () => {
    setFavouritesOnly(false);
    setSupplier("ALL");
    setTopCategory("ALL");
    setSubCategory("ALL");
    setTrade("ALL");
    setBrand("ALL");
  };

  return (
    <>
      <PageHeader
        title="Materials"
        subtitle="The things you install, kept once with their photo, brand, category and what they cost you. Quotes add your markup; handover sheets list them per room."
        meta={matching == null ? undefined : `${matching.toLocaleString("en-AU")} ${matching === 1 ? "material" : "materials"}${matching > rows.length ? `, showing the first ${rows.length}: search or pick a category to narrow it down` : ""}`}
        actions={canManage && <ActionButton icon={<Plus />} label="Add material" onClick={() => setAdding({ name: query.trim() })} />}
      />
      <Stack>
        <SearchInput
          label={supplierName ? `Search ${supplierName}'s materials` : "Search materials"}
          placeholder={supplierName ? `Search ${supplierName}: name, their description or code` : "Name, brand, model, category or supplier's code"}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {query.trim() && (
          <label className="-mt-2 flex min-h-touch items-center gap-3 text-sm">
            <Checkbox checked={startsWith} onCheckedChange={(checked) => setStartsWith(checked === true)} />
            <span>Name starts with &ldquo;{query.trim()}&rdquo; (finds ZIP… but not EZIPIT…)</span>
          </label>
        )}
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
          {canSetMarkups && (
            <a href="/materials/markups" className="flex min-h-touch items-center font-semibold text-primary">
              Markups
            </a>
          )}
        </div>
        {/* What's filtered, each one quick to take off. */}
        {activeFilters.length > 0 && (
          <Scroller axis="x" className="flex gap-2" role="group" aria-label="Filters on">
            {activeFilters.map((active) => (
              <button
                key={active.key}
                type="button"
                onClick={active.clear}
                aria-label={`Take off ${active.label}`}
                className="flex h-touch shrink-0 items-center gap-1.5 rounded-full bg-primary/15 pr-3 pl-4 text-sm font-semibold whitespace-nowrap text-foreground hover:bg-primary/25"
              >
                {active.label}
                <X aria-hidden className="size-4" />
              </button>
            ))}
            {activeFilters.length > 1 && (
              <button type="button" onClick={clearFilters} className="flex h-touch shrink-0 items-center px-3 text-sm font-semibold whitespace-nowrap text-muted-foreground hover:text-foreground">
                Clear all
              </button>
            )}
          </Scroller>
        )}
        {notice && (
          <p role="status" className="rounded-lg bg-success/10 px-4 py-3 text-sm">
            {notice}
          </p>
        )}
        <Section
          flush
          title={selecting ? (tickedCount ? `${tickedCount.toLocaleString("en-AU")} ticked` : "Tick the ones to change") : undefined}
          leading={
            // Always there: My favourites can always be picked.
            <Button variant="outline" onClick={() => setFiltersOpen(true)} aria-label={activeFilters.length ? `Filters, ${activeFilters.length} on` : "Filters"}>
              <SlidersHorizontal aria-hidden /> Filters
              {activeFilters.length > 0 && (
                <span className="flex size-5 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground tabular-nums">{activeFilters.length}</span>
              )}
            </Button>
          }
          actions={
            canManage &&
            shown.length > 0 &&
            (selecting ? (
              <Button variant="ghost" onClick={stopSelecting}>
                <X aria-hidden /> Done
              </Button>
            ) : (
              <Button variant="outline" onClick={() => setSelecting(true)}>
                <CheckSquare aria-hidden /> Select
              </Button>
            ))
          }
        >
          {selecting && shown.length > 0 && (
            <div className="flex flex-wrap gap-x-5 px-4 pb-2 text-sm sm:px-5">
              <button type="button" className="min-h-touch font-semibold text-primary" onClick={() => (setAllMatching(false), setTicked(new Set(shown.map((row) => row.id))))}>
                Tick these {shown.length.toLocaleString("en-AU")}
              </button>
              {matching != null && matching > shown.length && (
                <button type="button" className="min-h-touch font-semibold text-primary" onClick={() => (setTicked(new Set()), setAllMatching(true))}>
                  Tick all {matching.toLocaleString("en-AU")} that match
                </button>
              )}
              {tickedCount > 0 && (
                <button type="button" className="min-h-touch text-muted-foreground" onClick={() => (setTicked(new Set()), setAllMatching(false))}>
                  Untick all
                </button>
              )}
            </div>
          )}
          {shown.length === 0 ? (
            <EmptyState
              title={
                favouritesOnly && activeFilters.length === 1 && !query.trim()
                  ? "No favourites yet"
                  : filtered
                    ? supplierName && !query.trim()
                      ? `Nothing from ${supplierName} yet`
                      : "Nothing matches"
                    : "No materials yet"
              }
            >
              {favouritesOnly && "Tap ☆ on a material to keep it at the top when you pick materials for a quote or a job. Your favourites are your own."}
              {!filtered && canManage && "Add the things you install most: a photo, the brand, the model and the finish. Or import a supplier's price list to bring in everything at once."}
            </EmptyState>
          ) : (
            <List>
              {shown.map((row) => (
                <li key={row.id} className="flex items-center pr-2 sm:pr-3">
                  <a
                    href={`/materials/${row.id}`}
                    onClick={(event) => {
                      if (!selecting) return;
                      event.preventDefault();
                      tick(row.id);
                    }}
                    aria-pressed={selecting ? allMatching || ticked.has(row.id) : undefined}
                    className="flex min-h-touch-lg min-w-0 flex-1 items-center gap-3 px-4 py-2.5 hover:bg-hover active:bg-hover sm:px-5"
                  >
                    {selecting && <Checkbox checked={allMatching || ticked.has(row.id)} tabIndex={-1} aria-hidden className="pointer-events-none" />}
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
                  {!selecting && <FavouriteStar materialId={row.id} favourite={!!row.favourite} onChange={(favourite) => setRows((current) => current.map((entry) => (entry.id === row.id ? { ...entry, favourite } : entry)))} />}
                </li>
              ))}
            </List>
          )}
        </Section>
        {selecting && tickedCount > 0 && (
          <div className="sticky bottom-24 z-10 flex items-center gap-3 rounded-xl bg-card p-3 shadow-lg md:bottom-4">
            <span className="min-w-0 flex-1 text-sm font-semibold">
              {tickedCount.toLocaleString("en-AU")} {tickedCount === 1 ? "material" : "materials"}
            </span>
            <Button onClick={() => setBulk(allMatching ? { filter, count: tickedCount } : { ids: [...ticked], count: tickedCount })}>Change brand or category</Button>
          </div>
        )}
      </Stack>
      {bulk && (
        <BulkSheet
          target={bulk}
          brands={brands}
          categories={categories}
          onClose={() => setBulk(null)}
          onDone={async (message) => {
            setBulk(null);
            stopSelecting();
            setNotice(message);
            const [freshBrands, freshCategories] = await Promise.all([api<BrandJson[]>("/materials/brands"), api<CategoryJson[]>("/materials/categories")]);
            setBrands(freshBrands);
            setCategories(freshCategories);
            await load();
          }}
        />
      )}
      {filtersOpen && (
        <Sheet open onOpenChange={(open) => !open && setFiltersOpen(false)}>
          <SheetContent
            title="Filters"
            footer={
              <div className="flex w-full items-center gap-3">
                <Button variant="ghost" onClick={clearFilters} disabled={!activeFilters.length}>
                  Clear all
                </Button>
                <Button size="lg" className="flex-1" onClick={() => setFiltersOpen(false)}>
                  {matching == null ? "Show materials" : `Show ${matching.toLocaleString("en-AU")} ${matching === 1 ? "material" : "materials"}`}
                </Button>
              </div>
            }
          >
            <div className="flex flex-col gap-5 px-2 pb-2">
              <FilterGroup title="Show">
                <Scroller axis="x" className="flex gap-2" role="group" aria-label="Show">
                  <button type="button" aria-pressed={!favouritesOnly} onClick={() => setFavouritesOnly(false)} className={chipClass(!favouritesOnly)}>
                    All materials
                  </button>
                  <button type="button" aria-pressed={favouritesOnly} onClick={() => setFavouritesOnly(true)} className={cn(chipClass(favouritesOnly), "inline-flex items-center gap-1.5")}>
                    <Star className={cn("size-4", favouritesOnly && "fill-current")} aria-hidden /> My favourites
                  </button>
                </Scroller>
              </FilterGroup>
              {suppliers.length > 0 && (
                <FilterGroup title="Supplier">
                  <Scroller axis="x" className="flex gap-2" role="group" aria-label="Filter by supplier">
                    {[{ id: "ALL", name: "All suppliers" }, ...suppliers].map((chip) => (
                      <button key={chip.id} type="button" aria-pressed={chip.id === supplier} onClick={() => setSupplier(chip.id)} className={chipClass(chip.id === supplier)}>
                        {chip.name}
                      </button>
                    ))}
                  </Scroller>
                </FilterGroup>
              )}
              {tops.length > 0 && (
                <FilterGroup title="Category">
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
                  {subs.length > 0 && (
                    <Scroller axis="x" className="flex gap-2" role="group" aria-label="Filter by subcategory">
                      {[{ id: "ALL", name: "All of them" }, ...subs].map((chip) => (
                        <button key={chip.id} type="button" aria-pressed={chip.id === subCategory} onClick={() => setSubCategory(chip.id)} className={chipClass(chip.id === subCategory)}>
                          {chip.name}
                        </button>
                      ))}
                    </Scroller>
                  )}
                </FilterGroup>
              )}
              {trades.length > 1 && (
                <FilterGroup title="Trade">
                  <Scroller axis="x" className="flex gap-2" role="group" aria-label="Filter by trade">
                    {[{ id: "ALL", name: "All trades" }, ...trades].map((chip) => (
                      <button key={chip.id} type="button" aria-pressed={chip.id === trade} onClick={() => setTrade(chip.id)} className={chipClass(chip.id === trade)}>
                        {chip.name}
                      </button>
                    ))}
                  </Scroller>
                </FilterGroup>
              )}
              {brands.length > 0 && (
                <FilterGroup
                  title="Brand"
                  link={
                    canManage && (
                      <a href="/brands" className="flex min-h-touch items-center text-sm font-semibold text-primary">
                        Edit brands
                      </a>
                    )
                  }
                >
                  <BrandChips brands={brands} value={brand} onChange={setBrand} bare />
                </FilterGroup>
              )}
            </div>
          </SheetContent>
        </Sheet>
      )}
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

/** One kind of filter in the Filters sheet: a heading and its chips. */
function FilterGroup({ title, link, children }: { title: string; link?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-muted-foreground">{title}</h3>
        {link}
      </div>
      {children}
    </section>
  );
}

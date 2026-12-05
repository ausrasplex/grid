"use client";

// Settings › Materials: the things the business installs (docs/materials-block.md §1).
import { useEffect, useMemo, useState } from "react";
import { CheckSquare, Plus, X } from "lucide-react";
import { ActionButton, Button, Checkbox, EmptyState, List, PageHeader, Scroller, SearchInput, Section, Stack, api, cn } from "@grid/ui";
import { MATERIAL_TRADES, tradeName } from "../trades";
import { materialMeta } from "../words";
import { BrandChips, type BrandFilter } from "./Brands";
import { MaterialSheet } from "./MaterialSheet";
import { BulkSheet, type BulkTarget } from "./BulkSheet";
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
}: {
  initial: MaterialJson[];
  initialBrands: BrandJson[];
  categories: CategoryJson[];
  /** The wholesalers, for people who can see costs (else none). */
  suppliers: { id: string; name: string }[];
  canManage: boolean;
  canImport: boolean;
  canSeeCosts: boolean;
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

  /** The list's filters, as the API takes them (the list, its count and "all that match"). */
  const filter = useMemo(() => {
    const values: Record<string, string> = {};
    if (query.trim()) values.q = query.trim();
    if (query.trim() && startsWith) values.starts = "1";
    if (brand !== "ALL") values.brand = brand;
    if (category !== "ALL") values.category = category;
    if (trade !== "ALL") values.trade = trade;
    if (supplier !== "ALL") values.supplier = supplier;
    return values;
  }, [query, startsWith, brand, category, trade, supplier]);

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
  const filtered = !!query || brand !== "ALL" || trade !== "ALL" || category !== "ALL" || supplier !== "ALL";
  const tops = categories.filter((entry) => !entry.parentId);
  const subs = categories.filter((entry) => entry.parentId && entry.parentId === topCategory);

  return (
    <>
      <PageHeader
        title="Materials"
        subtitle="The things you install, kept once with their photo, brand, category and what they cost you. Quotes add your markup; handover sheets list them per room."
        meta={matching == null ? undefined : `${matching.toLocaleString("en-AU")} ${matching === 1 ? "material" : "materials"}${matching > rows.length ? `, showing the first ${rows.length}: search or pick a category to narrow it down` : ""}`}
        actions={canManage && <ActionButton icon={<Plus />} label="Add material" onClick={() => setAdding({ name: query.trim() })} />}
      />
      <Stack>
        {suppliers.length > 0 && (
          <Scroller axis="x" className="flex gap-2" role="group" aria-label="Filter by supplier">
            {[{ id: "ALL", name: "All suppliers" }, ...suppliers].map((chip) => (
              <button key={chip.id} type="button" aria-pressed={chip.id === supplier} onClick={() => setSupplier(chip.id)} className={chipClass(chip.id === supplier)}>
                {chip.name}
              </button>
            ))}
          </Scroller>
        )}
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
        {notice && (
          <p role="status" className="rounded-lg bg-success/10 px-4 py-3 text-sm">
            {notice}
          </p>
        )}
        <Section
          flush
          title={selecting ? (tickedCount ? `${tickedCount.toLocaleString("en-AU")} ticked` : "Tick the ones to change") : undefined}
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
            <EmptyState title={filtered ? (supplierName && !query.trim() ? `Nothing from ${supplierName} yet` : "Nothing matches") : "No materials yet"}>
              {!filtered && canManage && "Add the things you install most: a photo, the brand, the model and the finish. Or import a supplier's price list to bring in everything at once."}
            </EmptyState>
          ) : (
            <List>
              {shown.map((row) => (
                <li key={row.id}>
                  <a
                    href={`/materials/${row.id}`}
                    onClick={(event) => {
                      if (!selecting) return;
                      event.preventDefault();
                      tick(row.id);
                    }}
                    aria-pressed={selecting ? allMatching || ticked.has(row.id) : undefined}
                    className="flex min-h-touch-lg items-center gap-3 px-4 py-2.5 hover:bg-hover active:bg-hover sm:px-5"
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

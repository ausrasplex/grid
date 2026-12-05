"use client";

// What materials cost, their categories and suppliers (docs/materials-block.md §6):
// the material page's Prices section, Materials › Categories and Settings › Suppliers.
import { useState } from "react";
import { FileSpreadsheet, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { ActionButton, Alert, Badge, Button, EmptyState, Field, FormActions, List, PageHeader, Section, SelectField, Sheet, SheetContent, Stack, api, buttonVariants, useAction } from "@grid/ui";
import { formatCost, type CategoryJson } from "./shared";

const dateText = (iso: string) => new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

// ---------------------------------------------------------------------------
// The material page: each supplier's price, Buy from, and the cost's history
// ---------------------------------------------------------------------------

interface MaterialPricesJson {
  suppliers: { supplierId: string; supplier: string; code: string; description: string | null; tradePrice: number | null; listPrice: number | null; cost: number | null; unit: string | null; updatedAt: string; buyFrom: boolean }[];
  history: { at: string; cost: number | null; previous: number | null; source: string; supplier: string | null }[];
}

const SOURCE_WORDS: Record<string, string> = { MANUAL: "Typed in", IMPORT: "Price list", SUPPLIER: "Bought from" };

export function MaterialPricesSection({ materialId, initial, canChoose }: { materialId: string; initial: MaterialPricesJson; canChoose: boolean }) {
  const [prices, setPrices] = useState(initial);
  const action = useAction();
  const cheapest = Math.min(...prices.suppliers.map((entry) => entry.cost ?? Infinity));

  const buyFrom = (supplierId: string) =>
    action.run(async () => {
      setPrices(await api<MaterialPricesJson>(`/materials/${materialId}/buy-from`, { method: "PUT", body: { supplierId } }));
      // The cost at the top of the page changes too.
      window.location.reload();
    });

  return (
    <>
      <Section title="Suppliers" description={prices.suppliers.length ? "The cost comes from the one you buy from. Their next price list moves it." : undefined} flush>
        {prices.suppliers.length === 0 ? (
          <p className="px-4 pb-4 text-muted-foreground sm:px-5">No supplier has a price for this yet. Import a price list, or type the cost in.</p>
        ) : (
          <List>
            {prices.suppliers.map((entry) => (
              <li key={entry.supplierId} className="flex min-h-touch-lg items-center gap-3 px-4 py-2.5 sm:px-5">
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2 font-semibold">
                    {entry.supplier}
                    {entry.buyFrom && <Badge>Buy from</Badge>}
                    {!entry.buyFrom && entry.cost === cheapest && prices.suppliers.length > 1 && <Badge variant="outline">Cheapest</Badge>}
                  </span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {[entry.code, entry.tradePrice != null && entry.listPrice != null ? `list ${formatCost(entry.listPrice)}` : null, `updated ${dateText(entry.updatedAt)}`].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="shrink-0 text-right font-semibold tabular-nums">{entry.cost == null ? "–" : formatCost(entry.cost)}</span>
                {canChoose && !entry.buyFrom && (
                  <Button variant="outline" size="sm" disabled={action.busy} onClick={() => void buyFrom(entry.supplierId)}>
                    Buy from
                  </Button>
                )}
              </li>
            ))}
          </List>
        )}
        {action.error && (
          <div className="px-4 pb-4 sm:px-5">
            <Alert variant="error">{action.error}</Alert>
          </div>
        )}
      </Section>
      {prices.history.length > 0 && (
        <Section title="Cost history" flush>
          <List>
            {prices.history.map((entry, index) => (
              <li key={`${entry.at}-${index}`} className="flex items-center gap-3 px-4 py-2.5 text-sm sm:px-5">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{dateText(entry.at)}</span>
                  <span className="block text-muted-foreground">{[SOURCE_WORDS[entry.source] ?? entry.source, entry.supplier].filter(Boolean).join(": ")}</span>
                </span>
                <span className="shrink-0 text-right tabular-nums">
                  {entry.previous != null && <span className="text-muted-foreground line-through">{formatCost(entry.previous)}</span>} {entry.cost == null ? "None" : formatCost(entry.cost)}
                </span>
              </li>
            ))}
          </List>
        </Section>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Materials › Categories
// ---------------------------------------------------------------------------

export function CategoriesPage({ initial, canManage }: { initial: CategoryJson[]; canManage: boolean }) {
  const [categories, setCategories] = useState(initial);
  const [editing, setEditing] = useState<Partial<CategoryJson> | null>(null);
  const reload = async () => setCategories(await api<CategoryJson[]>("/materials/categories"));

  return (
    <>
      <PageHeader
        title="Categories"
        subtitle="Group materials so they're quicker to find: Cable, then Cable › TPS. A supplier's price list can bring its own in."
        actions={canManage && <ActionButton icon={<Plus />} label="Add category" onClick={() => setEditing({ parentId: null })} />}
      />
      <Section flush>
        {categories.length === 0 ? (
          <EmptyState title="No categories yet">Add your own, or import a supplier&apos;s price list with a category column.</EmptyState>
        ) : (
          <List>
            {categories.map((category) => (
              <li key={category.id}>
                <button
                  type="button"
                  disabled={!canManage}
                  onClick={() => setEditing(category)}
                  className="flex min-h-touch-lg w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-hover active:bg-hover disabled:hover:bg-transparent sm:px-5"
                >
                  <span className={category.parentId ? "min-w-0 flex-1 pl-6" : "min-w-0 flex-1"}>
                    <span className={category.parentId ? "block truncate" : "block truncate font-semibold"}>{category.name}</span>
                  </span>
                  <a href={`/materials?category=${category.id}`} onClick={(event) => event.stopPropagation()} className="shrink-0 text-sm text-muted-foreground tabular-nums hover:text-foreground">
                    {category.materials} {category.materials === 1 ? "material" : "materials"}
                  </a>
                </button>
              </li>
            ))}
          </List>
        )}
      </Section>
      {editing && (
        <CategorySheet
          category={editing}
          tops={categories.filter((entry) => !entry.parentId && entry.id !== editing.id)}
          hasChildren={categories.some((entry) => entry.parentId && entry.parentId === editing.id)}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await reload();
          }}
        />
      )}
    </>
  );
}

function CategorySheet({ category, tops, hasChildren, onClose, onSaved }: { category: Partial<CategoryJson>; tops: CategoryJson[]; hasChildren: boolean; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(category.name ?? "");
  const [parentId, setParentId] = useState(category.parentId ?? "");
  const action = useAction();
  const save = () =>
    action.run(async () => {
      const body = { name, parentId: parentId || null };
      await (category.id ? api(`/materials/categories/${category.id}`, { method: "PUT", body }) : api("/materials/categories", { body }));
      onSaved();
    });
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent desktop="dialog" title={category.id ? "Change category" : "New category"}>
        <form
          className="flex flex-col gap-3 px-2"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <Field label="Name" placeholder="e.g. Cable" value={name} onChange={(event) => setName(event.target.value)} required autoFocus={!category.id} />
          {!hasChildren && (
            <SelectField
              label="Sits under"
              value={parentId}
              onChange={(event) => setParentId(event.target.value)}
              options={[{ value: "", label: "Nothing: a top category" }, ...tops.map((top) => ({ value: top.id, label: top.name }))]}
            />
          )}
          <Alert variant="error">{action.error}</Alert>
          <FormActions>
            {category.id && (
              <Button
                type="button"
                variant="ghost"
                className="text-destructive"
                disabled={action.busy}
                onClick={async () => {
                  if (!confirm(`Remove ${category.name}${hasChildren ? " and its subcategories" : ""}? Its materials stay, without a category.`)) return;
                  const done = await action.run(() => api(`/materials/categories/${category.id}`, { method: "DELETE" }));
                  if (done) onSaved();
                }}
              >
                <Trash2 aria-hidden /> Remove
              </Button>
            )}
            <Button type="submit" size="lg" disabled={action.busy}>
              {action.busy ? "Saving…" : "Save"}
            </Button>
          </FormActions>
        </form>
      </SheetContent>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Settings › Suppliers
// ---------------------------------------------------------------------------

export interface SupplierJson {
  id: string;
  name: string;
  account: string | null;
  mapping: unknown;
  lastImportAt: string | null;
  prices: number;
  materials: number;
  imports: { id: string; fileName: string | null; rows: number; added: number; linked: number; updated: number; unchanged: number; skipped: number; at: string }[];
}

export function SuppliersPage({ initial, canImport }: { initial: SupplierJson[]; canImport: boolean }) {
  const [suppliers, setSuppliers] = useState(initial);
  const [editing, setEditing] = useState<Partial<SupplierJson> | null>(null);
  const reload = async () => setSuppliers(await api<SupplierJson[]>("/materials/suppliers"));

  return (
    <>
      <PageHeader
        title="Suppliers"
        subtitle="The wholesalers you buy from. Import their price list (CSV or Excel) and your material costs follow it. Your markup stays on the quote."
        actions={canImport && <ActionButton icon={<Plus />} label="Add supplier" onClick={() => setEditing({})} />}
      />
      <Stack>
        {suppliers.length === 0 ? (
          <Section flush>
            <EmptyState title="No suppliers yet">
              {canImport ? "Import a price list from your wholesaler's trade portal: Grid remembers its columns for next time." : "Someone who can import price lists adds them."}
            </EmptyState>
            {canImport && (
              <div className="flex justify-center px-4 pb-6">
                <a href="/materials/import" className={buttonVariants()}>
                  <FileSpreadsheet /> Import a price list
                </a>
              </div>
            )}
          </Section>
        ) : (
          suppliers.map((supplier) => (
            <Section
              key={supplier.id}
              title={supplier.name}
              description={[supplier.account && `Account ${supplier.account}`, `${supplier.prices.toLocaleString("en-AU")} prices`, `${supplier.materials.toLocaleString("en-AU")} materials bought from them`].filter(Boolean).join(" · ")}
              actions={
                <div className="flex gap-2">
                  {supplier.prices > 0 && (
                    <a href={`/materials?supplier=${supplier.id}`} className={buttonVariants({ variant: "ghost" })}>
                      <Search /> Materials
                    </a>
                  )}
                  {canImport && (
                    <>
                      <Button variant="ghost" size="icon" aria-label={`Change ${supplier.name}`} onClick={() => setEditing(supplier)}>
                        <Pencil />
                      </Button>
                      <a href={`/materials/import?supplier=${supplier.id}`} className={buttonVariants({ variant: "outline" })}>
                        <FileSpreadsheet /> Import
                      </a>
                    </>
                  )}
                </div>
              }
              flush
            >
              {supplier.imports.length === 0 ? (
                <p className="px-4 pb-4 text-sm text-muted-foreground sm:px-5">No price list imported yet.</p>
              ) : (
                <List>
                  {supplier.imports.map((entry) => (
                    <li key={entry.id} className="flex flex-col gap-0.5 px-4 py-2.5 text-sm sm:px-5">
                      <span className="font-medium">
                        {dateText(entry.at)}
                        {entry.fileName && <span className="font-normal text-muted-foreground"> · {entry.fileName}</span>}
                      </span>
                      <span className="text-muted-foreground">
                        {[
                          `${entry.rows.toLocaleString("en-AU")} lines`,
                          entry.added && `${entry.added.toLocaleString("en-AU")} added`,
                          entry.linked && `${entry.linked.toLocaleString("en-AU")} matched`,
                          entry.updated && `${entry.updated.toLocaleString("en-AU")} ${entry.updated === 1 ? "cost" : "costs"} changed`,
                          entry.unchanged && `${entry.unchanged.toLocaleString("en-AU")} the same`,
                          entry.skipped && `${entry.skipped.toLocaleString("en-AU")} skipped`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </li>
                  ))}
                </List>
              )}
            </Section>
          ))
        )}
      </Stack>
      {editing && (
        <SupplierSheet
          supplier={editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await reload();
          }}
        />
      )}
    </>
  );
}

function SupplierSheet({ supplier, onClose, onSaved }: { supplier: Partial<SupplierJson>; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(supplier.name ?? "");
  const [account, setAccount] = useState(supplier.account ?? "");
  const action = useAction();
  const save = () =>
    action.run(async () => {
      const body = { name, account };
      await (supplier.id ? api(`/materials/suppliers/${supplier.id}`, { method: "PUT", body }) : api("/materials/suppliers", { body }));
      onSaved();
    });
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent desktop="dialog" title={supplier.id ? "Change supplier" : "New supplier"}>
        <form
          className="flex flex-col gap-3 px-2"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <Field label="Name" placeholder="e.g. Cooks Plumbing Supplies" value={name} onChange={(event) => setName(event.target.value)} required autoFocus={!supplier.id} />
          <Field label="Your account number" value={account} onChange={(event) => setAccount(event.target.value)} />
          <Alert variant="error">{action.error}</Alert>
          <FormActions>
            {supplier.id && (
              <Button
                type="button"
                variant="ghost"
                className="text-destructive"
                disabled={action.busy}
                onClick={async () => {
                  if (!confirm(`Remove ${supplier.name} and their prices? Materials bought from them keep their cost, as if typed in.`)) return;
                  const done = await action.run(() => api(`/materials/suppliers/${supplier.id}`, { method: "DELETE" }));
                  if (done) onSaved();
                }}
              >
                <Trash2 aria-hidden /> Remove
              </Button>
            )}
            <Button type="submit" size="lg" disabled={action.busy}>
              {action.busy ? "Saving…" : "Save"}
            </Button>
          </FormActions>
        </form>
      </SheetContent>
    </Sheet>
  );
}

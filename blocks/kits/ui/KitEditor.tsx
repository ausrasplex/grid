"use client";

// One Kit (docs/kits-block.md): its name, the client-facing description,
// category, lines (materials and labour from the price list, and Other
// items), how it's priced (adds up, or a fixed price) and how it shows on
// the PDF. The price for one updates as you go. A new Kit can start from
// the lines of a quote you've already done.

import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Copy, FileText, Hammer, Package, Plus, Receipt, Trash2 } from "lucide-react";
import { Alert, Badge, Button, Checkbox, Field, FormActions, Label, List, PageHeader, SearchInput, Section, Segmented, SelectField, Sheet, SheetContent, Stack, TapRow, api, useAction, cn, pickerLines } from "@grid/ui";
import { FavouriteStar, PickerGroupHeading, splitFavourites, useStarred } from "@grid/block-materials/components";
import { formatMoney } from "@grid/block-quotes/money";
import { marginLow, priceKit, type ItemPrice, type KitLineKind } from "../pricing";

export interface KitJson {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  pricing: "ADD_UP" | "FIXED";
  fixedSell: number | null;
  markupPct: number | null;
  display: "LINE" | "ITEMISED";
  lines: {
    id: string;
    kind: KitLineKind;
    priceItemId: string | null;
    description: string;
    qty: number;
    unit: string;
    sell: number | null;
    cost: number | null;
    customRate: boolean;
    markupPct: number | null;
    optional: boolean;
    wholeUnits: boolean;
  }[];
}

interface PriceItemJson {
  id: string;
  kind: "LABOUR" | "MATERIAL";
  name: string;
  unit: string;
  cost: number | null;
  sell: number;
  brand: string | null;
  /** A material item: the person's own Favourite in Materials (docs/materials-block.md §7). */
  favourite: boolean;
  materialId: string | null;
}

type EditLine = Omit<KitJson["lines"][number], "id"> & { key: string };

let lineCounter = 0;
const newKey = () => `k${++lineCounter}`;
const toNum = (text: string) => {
  const value = Number(text.replace(/[$,\s%]/g, ""));
  return Number.isFinite(value) ? value : 0;
};
const optNum = (text: string) => (text.trim() === "" ? null : toNum(text));
const KIND_WORD: Record<KitLineKind, string> = { LABOUR: "Labour", MATERIAL: "Material", OTHER: "Other" };

export function KitEditor({
  initial,
  categories,
  canManage,
  canSeeCosts,
  marginTargetPct,
  displayLocked,
  currency,
  locale,
  taxName,
}: {
  /** Null for a new Kit. */
  initial: KitJson | null;
  categories: string[];
  canManage: boolean;
  canSeeCosts: boolean;
  marginTargetPct: number | null;
  /** Settings › Kits says every Kit is one line on the PDF. */
  displayLocked: boolean;
  currency: string;
  locale: string;
  taxName: string;
}) {
  const [form, setForm] = useState({
    name: initial?.name ?? "",
    description: initial?.description ?? "",
    category: initial?.category ?? "",
    pricing: initial?.pricing ?? ("ADD_UP" as "ADD_UP" | "FIXED"),
    fixedSell: initial?.fixedSell == null ? "" : String(initial.fixedSell),
    markupPct: initial?.markupPct == null ? "" : String(initial.markupPct),
    display: initial?.display ?? ("LINE" as "LINE" | "ITEMISED"),
  });
  const [lines, setLines] = useState<EditLine[]>(() => (initial?.lines ?? []).map(({ id: _id, ...line }) => ({ ...line, key: newKey() })));
  const [items, setItems] = useState<PriceItemJson[] | null>(null);
  const [editing, setEditing] = useState<EditLine | null>(null);
  const [fromQuote, setFromQuote] = useState(false);
  const action = useAction();
  const money = (cents: number) => formatMoney(cents, currency, locale);

  useEffect(() => {
    void api<PriceItemJson[]>("/quotes/items")
      .then(setItems)
      .catch(() => setItems([]));
  }, []);
  const itemMap = useMemo(() => new Map((items ?? []).map((item) => [item.id, item])), [items]);
  const prices = useMemo(
    () =>
      new Map<string, ItemPrice>(
        (items ?? []).map((item) => [item.id, { name: item.name, unit: item.unit, costCents: item.cost == null ? null : Math.round(item.cost * 100), sellCents: Math.round(item.sell * 100), removed: false }]),
      ),
    [items],
  );
  const pricingLines = lines.map((line) => ({ ...line, sellCents: line.sell == null ? null : Math.round(line.sell * 100), costCents: line.cost == null ? null : Math.round(line.cost * 100) }));
  const kitPricing = { pricing: form.pricing, fixedSellCents: form.pricing === "FIXED" && form.fixedSell.trim() ? Math.round(toNum(form.fixedSell) * 100) : null, markupPct: optNum(form.markupPct) };
  const price = priceKit(kitPricing, pricingLines, prices);
  const withOptional = priceKit(kitPricing, pricingLines, prices, { chosenOptional: new Set(lines.map((_line, index) => index)) });
  const pricedByKey = new Map(withOptional.lines.map((priced) => [(priced.line as EditLine).key, priced]));
  const missing = items ? lines.filter((line) => line.priceItemId && !itemMap.has(line.priceItemId)).length : 0;

  const putLine = (line: EditLine) => setLines((current) => (current.some((existing) => existing.key === line.key) ? current.map((existing) => (existing.key === line.key ? line : existing)) : [...current, line]));
  const move = (key: string, direction: -1 | 1) =>
    setLines((current) => {
      const position = current.findIndex((line) => line.key === key);
      const target = position + direction;
      if (position < 0 || target < 0 || target >= current.length) return current;
      const copy = [...current];
      [copy[position], copy[target]] = [copy[target]!, copy[position]!];
      return copy;
    });
  const blank = (kind: KitLineKind): EditLine => ({
    key: newKey(),
    kind,
    priceItemId: null,
    description: kind === "LABOUR" ? "Labour" : "",
    qty: 1,
    unit: kind === "LABOUR" ? "hr" : "each",
    sell: null,
    cost: null,
    customRate: false,
    markupPct: null,
    optional: false,
    wholeUnits: false,
  });

  const save = () =>
    void action.run(async () => {
      const body = {
        name: form.name,
        description: form.description,
        category: form.category,
        pricing: form.pricing,
        fixedSell: form.pricing === "FIXED" ? optNum(form.fixedSell) : null,
        markupPct: canSeeCosts ? optNum(form.markupPct) : null,
        display: form.display,
        lines: lines.map(({ key: _key, ...line }) => line),
      };
      const saved = await api<KitJson>(initial ? `/kits/${initial.id}` : "/kits", { method: initial ? "PUT" : "POST", body });
      window.location.href = `/kits/${saved.id}`;
    });

  const editable = canManage;
  return (
    <>
      <PageHeader
        title={initial ? form.name || "Kit" : "New Kit"}
        meta={
          <span className="flex flex-wrap items-center gap-2">
            <span className="tabular-nums">
              {money(price.sellCents)} for one{form.pricing === "FIXED" ? " (fixed)" : ""}, ex {taxName}
            </span>
            {canSeeCosts && price.marginPct != null && <span className="text-muted-foreground">· {price.marginPct}% margin</span>}
            {canSeeCosts && marginLow(price.marginPct, marginTargetPct) && <Badge variant="warning">Margin low</Badge>}
          </span>
        }
      />
      <Stack>
        {missing > 0 && <Alert variant="error">{`${missing === 1 ? "A line's" : `${missing} lines'`} price list item has been removed. Swap ${missing === 1 ? "it" : "them"} for another, or this Kit can't be added to quotes.`}</Alert>}
        <Section title="Kit">
          <div className="flex flex-col gap-4">
            <Field label="Name" placeholder="e.g. Replace downlight" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} disabled={!editable} required />
            <div className="flex flex-col gap-2">
              <Label htmlFor="kit-description">Description</Label>
              <textarea
                id="kit-description"
                rows={2}
                disabled={!editable}
                placeholder="What the client reads, e.g. Remove existing fitting, supply and install LED downlight"
                value={form.description}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
                className="w-full rounded-md border border-input bg-card px-3 py-2 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <p className="text-sm text-muted-foreground">Shown under the Kit&apos;s line on the quote PDF.</p>
            </div>
            <Field label="Category" list="kit-categories" placeholder="e.g. Lighting, Power, Safety" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} disabled={!editable} />
            <datalist id="kit-categories">
              {categories.map((category) => (
                <option key={category} value={category} />
              ))}
            </datalist>
          </div>
        </Section>

        <Section
          flush
          title="Lines"
          description="How many of each for one of this Kit. Adding 6 to a quote multiplies them all."
          actions={
            editable && (
              <div className="flex gap-2">
                {!initial && (
                  <Button variant="outline" size="sm" onClick={() => setFromQuote(true)}>
                    <FileText /> <span className="hidden sm:inline">From a quote</span>
                  </Button>
                )}
              </div>
            )
          }
        >
          {lines.length > 0 && (
            <List>
              {lines.map((line) => {
                const priced = pricedByKey.get(line.key);
                const item = line.priceItemId ? itemMap.get(line.priceItemId) : undefined;
                const name = line.description || item?.name || (line.priceItemId && items ? "Removed from the price list" : "Pick an item");
                return (
                  <TapRow
                    key={line.key}
                    leading={line.kind === "LABOUR" ? <Hammer aria-hidden className="size-5 shrink-0 text-primary" /> : line.kind === "MATERIAL" ? <Package aria-hidden className="size-5 shrink-0 text-primary" /> : <Receipt aria-hidden className="size-5 shrink-0 text-primary" />}
                    title={name}
                    meta={`${KIND_WORD[line.kind]} · ${line.qty} ${line.unit}${priced ? ` × ${money(priced.unitSellCents)} = ${money(priced.sellCents)}` : ""}${line.kind === "LABOUR" && item && !line.customRate ? ` · ${item.name} rate` : ""}`}
                    badges={
                      <>
                        {line.optional && <Badge>Optional</Badge>}
                        {line.customRate && <Badge>Custom rate</Badge>}
                        {canSeeCosts && line.markupPct != null && <Badge>Custom markup {line.markupPct}%</Badge>}
                        {line.wholeUnits && <Badge>Whole units</Badge>}
                        {line.priceItemId && items && !item && <Badge variant="destructive">Swap item</Badge>}
                      </>
                    }
                    onClick={() => editable && setEditing(line)}
                  />
                );
              })}
            </List>
          )}
          {editable && (
            <div className="flex flex-wrap gap-2 border-t px-4 py-3 sm:px-5">
              <Button variant="outline" onClick={() => setEditing(blank("MATERIAL"))}>
                <Plus /> Material
              </Button>
              <Button variant="outline" onClick={() => setEditing(blank("LABOUR"))}>
                <Plus /> Labour
              </Button>
              <Button variant="outline" onClick={() => setEditing(blank("OTHER"))}>
                <Plus /> Other
              </Button>
            </div>
          )}
          {withOptional.lines.some((priced) => priced.line.optional) && <p className="border-t px-4 py-3 text-sm text-muted-foreground sm:px-5">Optional lines are ticked off when adding the Kit, and aren&apos;t in its price here.</p>}
        </Section>

        <Section title="Price">
          <div className="flex flex-col gap-4">
            <Segmented
              label="Pricing"
              value={form.pricing}
              onChange={(pricing) => editable && setForm({ ...form, pricing })}
              items={[
                { value: "ADD_UP", label: "Adds up" },
                { value: "FIXED", label: "Fixed price" },
              ]}
            />
            {form.pricing === "FIXED" ? (
              <Field
                label={`Fixed price for one, ex ${taxName}`}
                inputMode="decimal"
                placeholder="0.00"
                value={form.fixedSell}
                onChange={(event) => setForm({ ...form, fixedSell: event.target.value })}
                disabled={!editable}
                hint={`Its lines add up to ${money(priceKit({ ...kitPricing, pricing: "ADD_UP" }, pricingLines, prices).sellCents)}. On a quote the fixed price is shared over them, and markups don't change it.`}
                required
              />
            ) : (
              canSeeCosts && (
                <Field
                  label="Kit markup % on materials"
                  inputMode="decimal"
                  placeholder="Each material's own price"
                  value={form.markupPct}
                  onChange={(event) => setForm({ ...form, markupPct: event.target.value })}
                  disabled={!editable}
                  hint="Prices its materials at cost plus this %, instead of their price list price. A line's own markup wins. Only you see it."
                />
              )
            )}
            <dl className="flex flex-col gap-1 text-sm tabular-nums">
              <div className="flex justify-between font-semibold">
                <dt>For one, ex {taxName}</dt>
                <dd>{money(price.sellCents)}</dd>
              </div>
              {canSeeCosts && (
                <div className="flex justify-between text-muted-foreground">
                  <dt>Cost · margin (only you see this)</dt>
                  <dd>
                    {money(price.costCents)}
                    {price.marginPct != null ? ` · ${price.marginPct}%` : " · add costs for a margin"}
                  </dd>
                </div>
              )}
            </dl>
            <div className="flex flex-col gap-2">
              <Label>On the quote PDF</Label>
              {displayLocked ? (
                <p className="text-sm text-muted-foreground">One line with its description under it: Settings › Kits says every Kit is one line.</p>
              ) : (
                <>
                  <Segmented
                    label="On the quote PDF"
                    value={form.display}
                    onChange={(display) => editable && setForm({ ...form, display })}
                    items={[
                      { value: "LINE", label: "One line" },
                      { value: "ITEMISED", label: "Itemised" },
                    ]}
                  />
                  <p className="text-sm text-muted-foreground">You can change it on each quote.</p>
                </>
              )}
            </div>
          </div>
        </Section>

        <Alert variant="error">{action.error}</Alert>
        {editable && (
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
            {initial ? <KitMenu kitId={initial.id} /> : <span />}
            <Button size="lg" disabled={action.busy || !form.name.trim() || !lines.length} onClick={save}>
              {action.busy ? "Saving…" : initial ? "Save Kit" : "Make Kit"}
            </Button>
          </div>
        )}
      </Stack>

      {editing && (
        <LineSheet
          line={editing}
          isNew={!lines.some((line) => line.key === editing.key)}
          items={items ?? []}
          canSeeCosts={canSeeCosts}
          money={money}
          onClose={() => setEditing(null)}
          onSave={(line) => (putLine(line), setEditing(null))}
          onDelete={() => (setLines((current) => current.filter((line) => line.key !== editing.key)), setEditing(null))}
          onMove={(direction) => move(editing.key, direction)}
        />
      )}
      {fromQuote && (
        <FromQuoteSheet
          onClose={() => setFromQuote(false)}
          onPick={(picked, title) => {
            setLines((current) => [...current, ...picked]);
            if (!form.name.trim()) setForm((current) => ({ ...current, name: title }));
            setFromQuote(false);
          }}
        />
      )}
    </>
  );
}

function KitMenu({ kitId }: { kitId: string }) {
  const action = useAction();
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant="ghost"
        disabled={action.busy}
        onClick={() =>
          void action.run(async () => {
            const copy = await api<{ id: string }>(`/kits/${kitId}/duplicate`, { body: {} });
            window.location.href = `/kits/${copy.id}`;
          })
        }
      >
        <Copy /> Duplicate
      </Button>
      {confirming ? (
        <Button
          variant="destructive"
          disabled={action.busy}
          onClick={() =>
            void action.run(async () => {
              await api(`/kits/${kitId}`, { method: "DELETE" });
              window.location.href = "/kits";
            })
          }
        >
          <Trash2 /> Yes, remove it
        </Button>
      ) : (
        <Button variant="ghost" className="text-destructive" onClick={() => setConfirming(true)}>
          <Trash2 /> Remove
        </Button>
      )}
      {action.error && <span className="text-sm text-destructive">{action.error}</span>}
    </div>
  );
}

function LineSheet({
  line,
  isNew,
  items,
  canSeeCosts,
  money,
  onClose,
  onSave,
  onDelete,
  onMove,
}: {
  line: EditLine;
  isNew: boolean;
  items: PriceItemJson[];
  canSeeCosts: boolean;
  money: (cents: number) => string;
  onClose: () => void;
  onSave: (line: EditLine) => void;
  onDelete: () => void;
  onMove: (direction: -1 | 1) => void;
}) {
  const [draft, setDraft] = useState({
    priceItemId: line.priceItemId,
    rate: line.customRate ? "CUSTOM" : (line.priceItemId ?? ""),
    description: line.description,
    qty: String(line.qty),
    unit: line.unit,
    sell: line.sell == null ? "" : String(line.sell),
    cost: line.cost == null ? "" : String(line.cost),
    markupPct: line.markupPct == null ? "" : String(line.markupPct),
    optional: line.optional,
    wholeUnits: line.wholeUnits,
  });
  const [query, setQuery] = useState("");
  const materials = items.filter((item) => item.kind === "MATERIAL");
  const rates = items.filter((item) => item.kind === "LABOUR");
  const picked = draft.priceItemId ? items.find((item) => item.id === draft.priceItemId) : undefined;
  const words = query.trim().toLowerCase();
  const matching = materials.filter((item) => !words || `${item.name} ${item.brand ?? ""}`.toLowerCase().includes(words));
  // The person's Favourites on top in their own group, then the first 30 of the rest.
  const { favourites, others } = splitFavourites(matching);
  const matches = [...favourites, ...others.slice(0, 30)];
  const { isStarred, setStarred } = useStarred(items);

  const done = () => {
    const customRate = line.kind === "LABOUR" && draft.rate === "CUSTOM";
    onSave({
      ...line,
      priceItemId: line.kind === "OTHER" ? null : line.kind === "LABOUR" ? (customRate ? null : draft.rate || null) : draft.priceItemId,
      description: draft.description.trim(),
      qty: toNum(draft.qty),
      unit: draft.unit.trim() || (line.kind === "MATERIAL" ? (picked?.unit ?? "each") : "each"),
      sell: line.kind === "OTHER" || customRate ? toNum(draft.sell) : null,
      cost: line.kind === "OTHER" && canSeeCosts ? optNum(draft.cost) : line.kind === "OTHER" ? line.cost : null,
      customRate,
      markupPct: line.kind === "MATERIAL" ? (canSeeCosts ? optNum(draft.markupPct) : line.markupPct) : null,
      optional: draft.optional,
      wholeUnits: line.kind === "MATERIAL" && draft.wholeUnits,
    });
  };
  const ready = line.kind === "MATERIAL" ? !!draft.priceItemId : line.kind === "LABOUR" ? !!draft.rate : !!draft.description.trim();

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent desktop="dialog" title={`${isNew ? "Add" : ""} ${KIND_WORD[line.kind]}`.trim()}>
        <form
          className="flex flex-col gap-3 px-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (ready) done();
          }}
        >
          {line.kind === "MATERIAL" && (
            <div className="flex flex-col gap-2">
              <Label>Material</Label>
              {picked ? (
                <div className="flex items-center justify-between gap-3 rounded-md bg-muted/50 px-3 py-2">
                  <span className="min-w-0">
                    <span className="block font-medium">{picked.name}</span>
                    <span className="block text-sm text-muted-foreground tabular-nums">
                      {money(Math.round(picked.sell * 100))} / {picked.unit}
                      {canSeeCosts && picked.cost != null && ` · cost ${money(Math.round(picked.cost * 100))}`}
                    </span>
                  </span>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setDraft({ ...draft, priceItemId: null })}>
                    Change
                  </Button>
                </div>
              ) : (
                <>
                  <SearchInput label="Search materials" placeholder="Search your price list" value={query} onChange={(event) => setQuery(event.target.value)} autoFocus />
                  <div className="flex max-h-72 flex-col gap-1 overflow-y-auto">
                    {[
                      { key: "favourites", heading: favourites.length ? "Favourites" : null, rows: favourites },
                      { key: "others", heading: favourites.length && others.length ? "All materials" : null, rows: others.slice(0, 30) },
                    ].map((group) =>
                      group.rows.length || (group.key === "others" && !matches.length) ? (
                        <div key={group.key} className="flex flex-col gap-1">
                          {group.heading && <PickerGroupHeading favourites={group.key === "favourites"}>{group.heading}</PickerGroupHeading>}
                          <ul className={cn("flex flex-col rounded-md border", pickerLines)}>
                            {group.rows.map((item) => (
                              <li key={item.id} className="flex items-center">
                                <button
                                  type="button"
                                  className="flex min-h-touch min-w-0 flex-1 items-center justify-between gap-3 px-3 py-2 text-left hover:bg-hover"
                                  onClick={() => setDraft({ ...draft, priceItemId: item.id, unit: item.unit })}
                                >
                                  <span className="min-w-0 truncate">{item.name}</span>
                                  <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                                    {money(Math.round(item.sell * 100))}/{item.unit}
                                  </span>
                                </button>
                                {item.materialId && <FavouriteStar materialId={item.materialId} favourite={isStarred(item)} onChange={(favourite) => setStarred(item.id, favourite)} />}
                              </li>
                            ))}
                            {!matches.length && <li className="px-3 py-3 text-sm text-muted-foreground">{materials.length ? "Nothing matches" : "No materials in the price list yet. Add them in Settings › Price list."}</li>}
                          </ul>
                        </div>
                      ) : null,
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {line.kind === "LABOUR" && (
            <SelectField
              label="Labour rate"
              value={draft.rate}
              onChange={(event) => setDraft({ ...draft, rate: event.target.value })}
              options={[
                { value: "", label: "Pick a rate" },
                ...rates.map((rate) => ({ value: rate.id, label: `${rate.name} · ${money(Math.round(rate.sell * 100))}/${rate.unit}` })),
                { value: "CUSTOM", label: "Custom rate" },
              ]}
              hint={rates.length ? "Your rates are the labour items in the price list." : "Add your labour rates (Standard, After hours…) to the price list."}
            />
          )}
          {((line.kind === "LABOUR" && draft.rate === "CUSTOM") || line.kind === "OTHER") && (
            <div className="grid grid-cols-2 gap-3">
              <Field label={line.kind === "LABOUR" ? "Rate per hour, ex tax" : "Price each, ex tax"} inputMode="decimal" placeholder="0.00" value={draft.sell} onChange={(event) => setDraft({ ...draft, sell: event.target.value })} required />
              {line.kind === "OTHER" && canSeeCosts && <Field label="Cost each" hint="Only you see this" inputMode="decimal" value={draft.cost} onChange={(event) => setDraft({ ...draft, cost: event.target.value })} />}
            </div>
          )}

          <Field
            label={line.kind === "OTHER" ? "Description" : "Description on the quote"}
            placeholder={line.kind === "MATERIAL" ? (picked?.name ?? "The material's name") : line.kind === "LABOUR" ? "Labour" : "e.g. Disposal of old fittings"}
            value={draft.description}
            onChange={(event) => setDraft({ ...draft, description: event.target.value })}
            hint={line.kind === "MATERIAL" ? "Leave blank to use the material's name" : undefined}
            required={line.kind === "OTHER"}
          />
          <div className="grid grid-cols-2 gap-3">
            <Field label={line.kind === "LABOUR" ? "Hours for one" : "How many for one"} inputMode="decimal" value={draft.qty} onChange={(event) => setDraft({ ...draft, qty: event.target.value })} required />
            <Field label="Unit" placeholder="each, hr, m" value={draft.unit} onChange={(event) => setDraft({ ...draft, unit: event.target.value })} />
          </div>
          {line.kind === "MATERIAL" && canSeeCosts && (
            <Field
              label="Markup % for this line"
              inputMode="decimal"
              placeholder="The Kit's, or the price list price"
              value={draft.markupPct}
              onChange={(event) => setDraft({ ...draft, markupPct: event.target.value })}
              hint="Wins over the Kit's markup. Needs the item's cost. Only you see it."
            />
          )}
          {line.kind === "MATERIAL" && (
            <label className="flex items-center gap-3">
              <Checkbox checked={draft.wholeUnits} onCheckedChange={(checked) => setDraft({ ...draft, wholeUnits: checked === true })} />
              <span>
                <span className="block">Sold in whole units</span>
                <span className="block text-sm text-muted-foreground">Rounds up after multiplying: 0.3 of a roll becomes 1 roll</span>
              </span>
            </label>
          )}
          <label className="flex items-center gap-3">
            <Checkbox checked={draft.optional} onCheckedChange={(checked) => setDraft({ ...draft, optional: checked === true })} />
            <span>
              <span className="block">Only sometimes needed</span>
              <span className="block text-sm text-muted-foreground">Ticked off when adding the Kit, e.g. a ceiling patch</span>
            </span>
          </label>
          <FormActions>
            {!isNew && (
              <div className="flex gap-2">
                <Button type="button" variant="ghost" className="text-destructive" onClick={onDelete}>
                  Remove
                </Button>
                <Button type="button" variant="ghost" size="icon" aria-label="Move up" onClick={() => onMove(-1)}>
                  <ArrowUp />
                </Button>
                <Button type="button" variant="ghost" size="icon" aria-label="Move down" onClick={() => onMove(1)}>
                  <ArrowDown />
                </Button>
              </div>
            )}
            <Button type="submit" disabled={!ready}>
              {isNew ? "Add line" : "Done"}
            </Button>
          </FormActions>
        </form>
      </SheetContent>
    </Sheet>
  );
}

interface QuoteRow {
  id: string;
  number: string;
  title: string;
}

interface QuoteLinesJson {
  title: string;
  lines: { priceItemId: string | null; kind: "LABOUR" | "MATERIAL" | null; description: string; qty: number; unit: string; sell: number; cost: number | null; optional: boolean; customRate?: boolean }[];
}

/** Start a Kit from a quote you've done: tick its lines and they come across (quantities as they were, to change for one). */
function FromQuoteSheet({ onClose, onPick }: { onClose: () => void; onPick: (lines: EditLine[], title: string) => void }) {
  const [quotes, setQuotes] = useState<QuoteRow[] | null>(null);
  const [query, setQuery] = useState("");
  const [quote, setQuote] = useState<QuoteLinesJson | null>(null);
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  const action = useAction();
  useEffect(() => {
    void api<QuoteRow[]>("/quotes?tab=all")
      .then(setQuotes)
      .catch(() => setQuotes([]));
  }, []);
  const words = query.trim().toLowerCase();
  const shown = (quotes ?? []).filter((row) => !words || `${row.number} ${row.title}`.toLowerCase().includes(words)).slice(0, 30);
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent desktop="dialog" title={quote ? "Pick the lines" : "Start from a quote"}>
        <div className="flex flex-col gap-3 px-2 pb-2">
          <Alert variant="error">{action.error}</Alert>
          {!quote ? (
            <>
              <SearchInput label="Search quotes" placeholder="Number or what it's for" value={query} onChange={(event) => setQuery(event.target.value)} />
              <ul className={cn("flex max-h-80 flex-col overflow-y-auto rounded-md border", pickerLines)}>
                {shown.map((row) => (
                  <li key={row.id}>
                    <button
                      type="button"
                      className="flex min-h-touch w-full flex-col px-3 py-2 text-left hover:bg-hover"
                      onClick={() =>
                        void action.run(async () => {
                          const loaded = await api<QuoteLinesJson>(`/quotes/${row.id}`);
                          setQuote(loaded);
                          setTicked(new Set(loaded.lines.map((_line, index) => index)));
                        })
                      }
                    >
                      <span className="font-medium">{row.title}</span>
                      <span className="text-sm text-muted-foreground">{row.number}</span>
                    </button>
                  </li>
                ))}
                {quotes && !shown.length && <li className="px-3 py-3 text-sm text-muted-foreground">No quotes found</li>}
              </ul>
            </>
          ) : (
            <>
              <ul className="flex max-h-80 flex-col divide-y overflow-y-auto rounded-md border">
                {quote.lines.map((line, index) => (
                  <li key={index}>
                    <label className="flex min-h-touch items-center gap-3 px-3 py-2">
                      <Checkbox
                        checked={ticked.has(index)}
                        onCheckedChange={(checked) =>
                          setTicked((current) => {
                            const next = new Set(current);
                            if (checked === true) next.add(index);
                            else next.delete(index);
                            return next;
                          })
                        }
                      />
                      <span className="min-w-0">
                        <span className="block font-medium">{line.description}</span>
                        <span className="block text-sm text-muted-foreground">
                          {line.qty} {line.unit} · {line.kind === "LABOUR" ? "Labour" : line.kind === "MATERIAL" ? "Material" : "Other"}
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <p className="text-sm text-muted-foreground">Their quantities come across as they were: change them to the amount for one.</p>
              <FormActions>
                <Button type="button" variant="ghost" onClick={() => setQuote(null)}>
                  Another quote
                </Button>
                <Button
                  type="button"
                  disabled={!ticked.size}
                  onClick={() =>
                    onPick(
                      quote.lines.flatMap((line, index) => {
                        if (!ticked.has(index)) return [];
                        // Price list lines stay linked to their item; anything else becomes an Other line.
                        const kind: KitLineKind = line.priceItemId && line.kind ? line.kind : line.kind === "LABOUR" ? "LABOUR" : "OTHER";
                        const custom = kind === "LABOUR" && (!line.priceItemId || !!line.customRate);
                        return [
                          {
                            key: newKey(),
                            kind,
                            priceItemId: kind === "OTHER" || custom ? null : line.priceItemId,
                            description: line.description,
                            qty: line.qty,
                            unit: line.unit,
                            sell: kind === "OTHER" || custom ? line.sell : null,
                            cost: kind === "OTHER" ? line.cost : null,
                            customRate: custom,
                            markupPct: null,
                            optional: line.optional,
                            wholeUnits: false,
                          },
                        ];
                      }),
                      quote.title,
                    )
                  }
                >
                  Add {ticked.size} {ticked.size === 1 ? "line" : "lines"}
                </Button>
              </FormActions>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

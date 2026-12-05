"use client";

// "Add a Kit" in the quote's Add sheet (the "quote.add" slot, docs/kits-
// block.md): pick a Kit (most used first, or search), say how many, tick
// any optional lines, change the labour rate if the job needs it, and its
// lines go on the quote priced from today's price list.

import { useEffect, useMemo, useState } from "react";
import { Package } from "lucide-react";
import { Alert, Badge, Button, Checkbox, Field, FormActions, Label, SearchInput, Segmented, SelectField, Sheet, SheetContent, api, useAction, useQuoteAdd, cn, pickerLines } from "@grid/ui";
import { formatMoney } from "@grid/block-quotes/money";
import type { KitRowJson } from "./KitsList";

interface KitDetailJson extends KitRowJson {
  display: "LINE" | "ITEMISED";
  lines: (KitRowJson["lines"][number] & { kind: "LABOUR" | "MATERIAL" | "OTHER"; description: string; itemName: string | null; qty: number; unit: string; optional: boolean; amount: number; priceItemId: string | null; customRate: boolean })[];
}

interface LabourRate {
  id: string;
  name: string;
  unit: string;
  sell: number;
}

export function AddKit({ currency, locale, taxName, displayLocked }: { currency: string; locale: string; taxName: string; displayLocked: boolean }) {
  const quote = useQuoteAdd();
  const [open, setOpen] = useState(false);
  const { register } = quote;
  useEffect(
    () =>
      register({
        id: "kits.add",
        label: "Kit",
        description: "A saved bundle of labour and materials, like Replace downlight × 6",
        icon: <Package className="size-5 shrink-0 text-primary" aria-hidden />,
        open: () => setOpen(true),
      }),
    // Registered once; the choice only opens this sheet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  if (!open) return null;
  return <AddKitSheet currency={currency} locale={locale} taxName={taxName} displayLocked={displayLocked} onClose={() => setOpen(false)} />;
}

function AddKitSheet({ currency, locale, taxName, displayLocked, onClose }: { currency: string; locale: string; taxName: string; displayLocked: boolean; onClose: () => void }) {
  const quote = useQuoteAdd();
  const [kits, setKits] = useState<KitDetailJson[] | null>(null);
  const [query, setQuery] = useState("");
  const [kit, setKit] = useState<KitDetailJson | null>(null);
  const [rates, setRates] = useState<LabourRate[]>([]);
  const [form, setForm] = useState({ qty: "1", optional: new Set<string>(), rate: "KIT", customRate: "", section: "", display: "KIT" as "KIT" | "LINE" | "ITEMISED" });
  const action = useAction();
  const money = (dollars: number) => formatMoney(Math.round(dollars * 100), currency, locale);

  useEffect(() => {
    void api<KitDetailJson[]>("/kits")
      .then(setKits)
      .catch(() => setKits([]));
    void api<LabourRate[]>("/quotes/items?kind=LABOUR")
      .then(setRates)
      .catch(() => setRates([]));
  }, []);
  const words = query.trim().toLowerCase();
  const shown = useMemo(() => (kits ?? []).filter((row) => !words || `${row.name} ${row.description ?? ""} ${row.category ?? ""}`.toLowerCase().includes(words)), [kits, words]);
  const qty = Number(form.qty.replace(",", "."));
  const qtyOk = Number.isFinite(qty) && qty > 0;
  const hasLabour = kit?.lines.some((line) => line.kind === "LABOUR") ?? false;
  // A rough price ex tax: the Kit's price for one, its chosen extras, times how many (the quote works it out exactly).
  const estimate = kit && qtyOk ? (kit.sell + kit.lines.filter((line) => line.optional && form.optional.has(line.id)).reduce((total, line) => total + line.amount, 0)) * qty : null;

  const add = () =>
    void action.run(async () => {
      if (!kit) return;
      await quote.save();
      await api(`/kits/${kit.id}/add`, {
        body: {
          quoteId: quote.quoteId,
          qty,
          optionalLineIds: [...form.optional],
          labour: form.rate === "KIT" ? null : form.rate === "CUSTOM" ? { customRate: Number(form.customRate) || 0 } : { priceItemId: form.rate },
          section: form.section.trim() || null,
          display: form.display === "KIT" ? null : form.display,
        },
      });
      await quote.reload();
      onClose();
    });

  return (
    <Sheet open onOpenChange={(next) => !next && onClose()}>
      <SheetContent desktop="dialog" title={kit ? kit.name : "Add a Kit"}>
        <div className="flex flex-col gap-3 px-2 pb-2">
          <Alert variant="error">{action.error}</Alert>
          {!kit ? (
            <>
              <SearchInput label="Search Kits" placeholder="Search your Kits" value={query} onChange={(event) => setQuery(event.target.value)} />
              <ul className={cn("flex max-h-[55vh] flex-col overflow-y-auto rounded-md border", pickerLines)}>
                {shown.map((row) => (
                  <li key={row.id}>
                    <button
                      type="button"
                      disabled={row.missing > 0}
                      className="flex min-h-touch w-full items-start justify-between gap-3 px-3 py-2 text-left enabled:hover:bg-hover disabled:opacity-60"
                      onClick={() => {
                        setKit(row);
                        setForm({ qty: "1", optional: new Set(), rate: "KIT", customRate: "", section: "", display: "KIT" });
                      }}
                    >
                      <span className="min-w-0">
                        <span className="block font-medium">{row.name}</span>
                        <span className="block text-sm text-muted-foreground">
                          {[row.category, `${row.lines.length} ${row.lines.length === 1 ? "line" : "lines"}`].filter(Boolean).join(" · ")}
                          {row.missing > 0 && " · needs fixing in Settings › Kits"}
                        </span>
                      </span>
                      <span className="shrink-0 font-semibold tabular-nums">{money(row.sell)}</span>
                    </button>
                  </li>
                ))}
                {kits && !shown.length && (
                  <li className="px-3 py-3 text-sm text-muted-foreground">{kits.length ? "Nothing matches" : "No Kits yet. Make them in Settings › Kits."}</li>
                )}
                {!kits && <li className="px-3 py-3 text-sm text-muted-foreground">Loading…</li>}
              </ul>
              <p className="text-sm text-muted-foreground">Prices are for one, ex {taxName}. Most used first.</p>
            </>
          ) : (
            <form
              className="flex flex-col gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (qtyOk) add();
              }}
            >
              {kit.description && <p className="text-sm whitespace-pre-line text-muted-foreground">{kit.description}</p>}
              <Field label="How many" inputMode="decimal" value={form.qty} onChange={(event) => setForm({ ...form, qty: event.target.value })} autoFocus required />
              <ul className="flex flex-col divide-y rounded-md border text-sm">
                {kit.lines.map((line) => (
                  <li key={line.id} className="flex items-center gap-3 px-3 py-2">
                    {line.optional ? (
                      <Checkbox
                        aria-label={`Include ${line.description || line.itemName}`}
                        checked={form.optional.has(line.id)}
                        onCheckedChange={(checked) =>
                          setForm((current) => {
                            const next = new Set(current.optional);
                            if (checked === true) next.add(line.id);
                            else next.delete(line.id);
                            return { ...current, optional: next };
                          })
                        }
                      />
                    ) : (
                      <span className="size-4 shrink-0" />
                    )}
                    <span className="min-w-0 flex-1">
                      {line.description || line.itemName}
                      {line.optional && <Badge className="ml-2">Optional</Badge>}
                    </span>
                    <span className="shrink-0 text-muted-foreground tabular-nums">
                      {qtyOk ? Math.round(line.qty * qty * 1000) / 1000 : line.qty} {line.unit}
                    </span>
                  </li>
                ))}
              </ul>
              {hasLabour && (
                <>
                  <SelectField
                    label="Labour rate"
                    value={form.rate}
                    onChange={(event) => setForm({ ...form, rate: event.target.value })}
                    options={[{ value: "KIT", label: "As the Kit says" }, ...rates.map((rate) => ({ value: rate.id, label: `${rate.name} · ${money(rate.sell)}/${rate.unit}` })), { value: "CUSTOM", label: "Custom rate" }]}
                    hint="For every labour line, e.g. After hours for this job"
                  />
                  {form.rate === "CUSTOM" && (
                    <Field
                      label={`Custom rate per hour (${quote.pricesIncludeTax ? "incl." : "ex"} ${taxName}, as this quote)`}
                      inputMode="decimal"
                      placeholder="0.00"
                      value={form.customRate}
                      onChange={(event) => setForm({ ...form, customRate: event.target.value })}
                      required
                    />
                  )}
                </>
              )}
              <Field label="Section" list="add-kit-sections" placeholder="Optional, e.g. Kitchen" value={form.section} onChange={(event) => setForm({ ...form, section: event.target.value })} />
              <datalist id="add-kit-sections">
                {quote.sections.map((section) => (
                  <option key={section} value={section} />
                ))}
              </datalist>
              {!displayLocked && (
                <div className="flex flex-col gap-2">
                  <Label>On the PDF</Label>
                  <Segmented
                    label="On the PDF"
                    value={form.display}
                    onChange={(display) => setForm({ ...form, display })}
                    items={[
                      { value: "KIT", label: `As the Kit (${kit.display === "LINE" ? "one line" : "itemised"})` },
                      { value: "LINE", label: "One line" },
                      { value: "ITEMISED", label: "Itemised" },
                    ]}
                  />
                </div>
              )}
              {estimate != null && (
                <p className="text-sm tabular-nums">
                  About <strong>{money(estimate)}</strong> ex {taxName}
                  {form.rate !== "KIT" && " before the labour rate change"}. Priced from today&apos;s costs and rates.
                </p>
              )}
              <FormActions>
                <Button type="button" variant="ghost" onClick={() => setKit(null)}>
                  Another Kit
                </Button>
                <Button type="submit" disabled={action.busy || !qtyOk}>
                  {action.busy ? "Adding…" : `Add ${qtyOk ? `${qty} × ` : ""}${kit.name}`}
                </Button>
              </FormActions>
            </form>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

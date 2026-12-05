"use client";

// A Kit on the quote screen (docs/kits-block.md): its heading row above its
// lines, and the sheet for changing it on this quote only: how many, the
// labour rate, its materials markup, one line or itemised on the PDF, its
// section and description. Unpack turns it into plain lines. The saved Kit
// (Settings › Kits) never changes from here.

import { useEffect, useState } from "react";
import { Package } from "lucide-react";
import { Badge, Button, Field, FormActions, Label, Segmented, SelectField, Sheet, SheetContent, api } from "@grid/ui";
import type { LineJson } from "./QuoteEditor";

const toNum = (text: string) => {
  const value = Number(text.replace(/[$,\s%]/g, ""));
  return Number.isFinite(value) ? value : 0;
};
const roundQty = (quantity: number) => Math.round(quantity * 1000) / 1000;

interface LabourRate {
  id: string;
  name: string;
  unit: string;
  cost: number | null;
  sell: number;
  taxCodeId: string | null;
}

/** The business's named labour rates (price list labour items), loaded once. */
export function useLabourRates(enabled: boolean): LabourRate[] | null {
  const [rates, setRates] = useState<LabourRate[] | null>(null);
  useEffect(() => {
    if (!enabled || rates) return;
    let live = true;
    void api<LabourRate[]>("/quotes/items?kind=LABOUR")
      .then((rows) => live && setRates(rows))
      .catch(() => live && setRates([]));
    return () => {
      live = false;
    };
  }, [enabled, rates]);
  return rates;
}

export function KitHeader({
  lines,
  amountCents,
  money,
  display,
  disabled,
  onOpen,
}: {
  lines: LineJson[];
  amountCents: number;
  money: (cents: number) => string;
  display: "LINE" | "ITEMISED";
  disabled: boolean;
  onOpen: () => void;
}) {
  const first = lines[0]!;
  return (
    <button type="button" disabled={disabled} onClick={onOpen} className="flex w-full items-start gap-3 bg-muted/40 px-4 py-3 text-left enabled:hover:bg-hover enabled:active:bg-hover sm:px-5">
      <Package className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">
          {first.kitName ?? "Kit"} × {first.kitQty ?? 1}
        </span>
        <span className="block text-sm text-muted-foreground">
          Kit · {lines.length} {lines.length === 1 ? "line" : "lines"} · {display === "LINE" ? "One line on the PDF" : "Itemised on the PDF"}
          {first.kitFixed && " · Fixed price"}
        </span>
      </span>
      <span className="shrink-0 font-semibold tabular-nums">{money(amountCents)}</span>
    </button>
  );
}

type Codes = { id: string; rate: number }[];

export function KitSheet({
  lines,
  sections,
  canSeeCosts,
  includesTax,
  codes,
  money,
  displayLocked,
  onClose,
  onChange,
  onRemove,
}: {
  lines: LineJson[];
  sections: string[];
  canSeeCosts: boolean;
  includesTax: boolean;
  codes: Codes;
  money: (cents: number) => string;
  /** Settings › Kits says every Kit is one line on the PDF. */
  displayLocked: boolean;
  onClose: () => void;
  /** Changes each of the Kit's lines (null removes it). */
  onChange: (change: (line: LineJson) => LineJson | null) => void;
  onRemove: () => void;
}) {
  const first = lines[0]!;
  const labourLines = lines.filter((line) => line.kind === "LABOUR");
  const materialLines = lines.filter((line) => line.kind === "MATERIAL");
  const rates = useLabourRates(labourLines.length > 0);
  // The rate the labour lines use now: one named rate, a custom rate, or a mix.
  const currentRate = (() => {
    if (!labourLines.length) return "";
    if (labourLines.every((line) => line.customRate)) return "CUSTOM";
    const ids = new Set(labourLines.map((line) => line.priceItemId ?? ""));
    return ids.size === 1 && !labourLines.some((line) => line.customRate) ? [...ids][0]! : "MIXED";
  })();
  const kitMarkup = materialLines.find((line) => line.markupFrom === "KIT")?.markupPct;
  const [draft, setDraft] = useState({
    qty: String(first.kitQty ?? 1),
    rate: currentRate,
    customRate: currentRate === "CUSTOM" ? String(labourLines[0]!.sell) : "",
    markup: kitMarkup == null ? "" : String(kitMarkup),
    display: first.kitDisplay ?? "ITEMISED",
    section: first.section ?? "",
    detail: first.kitDetail ?? "",
  });

  const save = () => {
    const oldQty = first.kitQty && first.kitQty > 0 ? first.kitQty : 1;
    const newQty = Math.max(0, toNum(draft.qty)) || oldQty;
    const rate = draft.rate !== currentRate || draft.rate === "CUSTOM" ? draft.rate : null;
    const namedRate = rate && rate !== "CUSTOM" && rate !== "MIXED" ? rates?.find((candidate) => candidate.id === rate) : undefined;
    const markupChanged = canSeeCosts && !first.kitFixed && draft.markup.trim() !== (kitMarkup == null ? "" : String(kitMarkup));
    onChange((line) => {
      let next: LineJson = { ...line, section: draft.section.trim() || null, kitDetail: draft.detail.trim() || null, kitDisplay: draft.display, kitQty: newQty };
      if (newQty !== oldQty) {
        const scaled = roundQty((line.qty / oldQty) * newQty);
        // Materials in whole units (a roll, a box) stay whole: round up.
        next.qty = line.kind === "MATERIAL" && Number.isInteger(line.qty) ? Math.ceil(scaled - 1e-9) : scaled;
      }
      if (line.kind === "LABOUR" && rate === "CUSTOM") next = { ...next, customRate: true, sell: Math.round(toNum(draft.customRate) * 100) / 100 };
      if (line.kind === "LABOUR" && namedRate) {
        const taxRate = codes.find((code) => code.id === namedRate.taxCodeId)?.rate ?? 0;
        next = {
          ...next,
          customRate: false,
          priceItemId: namedRate.id,
          sell: includesTax ? Math.round(namedRate.sell * (1 + taxRate) * 100) / 100 : namedRate.sell,
          cost: canSeeCosts ? namedRate.cost : line.cost,
          taxCodeId: namedRate.taxCodeId ?? line.taxCodeId,
        };
      }
      // The Kit's markup goes on its materials; a line's own (custom) markup is kept.
      if (markupChanged && line.kind === "MATERIAL" && line.markupFrom !== "LINE") {
        next = draft.markup.trim() === "" ? { ...next, markupPct: null, markupFrom: null } : { ...next, markupPct: toNum(draft.markup), markupFrom: "KIT" };
      }
      return next;
    });
    onClose();
  };

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent desktop="dialog" title={first.kitName ?? "Kit"}>
        <form
          className="flex flex-col gap-3 px-2"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <p className="text-sm text-muted-foreground">Changes here are for this quote only. The saved Kit in Settings › Kits stays as it is.</p>
          <Field label="How many" inputMode="decimal" value={draft.qty} onChange={(event) => setDraft({ ...draft, qty: event.target.value })} hint="Every line changes to match" required />
          {labourLines.length > 0 && (
            <>
              <SelectField
                label="Labour rate"
                value={draft.rate}
                onChange={(event) => setDraft({ ...draft, rate: event.target.value })}
                options={[
                  ...(currentRate === "MIXED" ? [{ value: "MIXED", label: "Mixed (as they are)" }] : []),
                  ...(rates ?? []).map((rate) => ({ value: rate.id, label: `${rate.name} · ${money(Math.round(rate.sell * 100))}/${rate.unit}` })),
                  { value: "CUSTOM", label: "Custom rate" },
                ]}
                hint={rates && !rates.length ? "Add labour rates in Labour & set prices to pick them here" : "For every labour line in this Kit"}
              />
              {draft.rate === "CUSTOM" && (
                <Field
                  label={`Custom rate per hour (${includesTax ? "incl." : "ex"} tax)`}
                  inputMode="decimal"
                  placeholder="0.00"
                  value={draft.customRate}
                  onChange={(event) => setDraft({ ...draft, customRate: event.target.value })}
                  required
                />
              )}
            </>
          )}
          {canSeeCosts && materialLines.length > 0 && !first.kitFixed && (
            <Field
              label="Kit markup % on materials"
              inputMode="decimal"
              placeholder="Each material's own price"
              value={draft.markup}
              onChange={(event) => setDraft({ ...draft, markup: event.target.value })}
              hint="Prices its materials at cost plus this %. A line's own markup still wins. Only you see it."
            />
          )}
          {first.kitFixed && <Badge variant="secondary">Fixed-price Kit: markups don&apos;t change its price</Badge>}
          <div className="flex flex-col gap-2">
            <Label>On the PDF</Label>
            {displayLocked ? (
              <p className="text-sm text-muted-foreground">One line, with its description under it (Settings › Kits says every Kit is one line).</p>
            ) : (
              <Segmented
                label="On the PDF"
                value={draft.display}
                onChange={(value) => setDraft({ ...draft, display: value })}
                items={[
                  { value: "LINE", label: "One line" },
                  { value: "ITEMISED", label: "Itemised" },
                ]}
              />
            )}
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="kit-detail">Description on the PDF</Label>
            <textarea
              id="kit-detail"
              rows={2}
              value={draft.detail}
              onChange={(event) => setDraft({ ...draft, detail: event.target.value })}
              className="w-full rounded-md border border-input bg-card px-3 py-2 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
          <Field
            label="Section"
            list="kit-sections"
            hint="Optional, e.g. Kitchen. For every line in this Kit."
            value={draft.section}
            onChange={(event) => setDraft({ ...draft, section: event.target.value })}
          />
          <datalist id="kit-sections">
            {sections.map((section) => (
              <option key={section} value={section} />
            ))}
          </datalist>
          <FormActions>
            <div className="flex gap-2">
              <Button type="button" variant="ghost" className="text-destructive" onClick={onRemove}>
                Remove Kit
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  onChange((line) => ({ ...line, kitGroup: null, kitId: null, kitName: null, kitDetail: null, kitQty: null, kitDisplay: null, kitFixed: false, markupFrom: line.markupFrom === "KIT" ? "LINE" : line.markupFrom }));
                  onClose();
                }}
              >
                Unpack
              </Button>
            </div>
            <Button type="submit">Done</Button>
          </FormActions>
        </form>
      </SheetContent>
    </Sheet>
  );
}

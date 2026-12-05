"use client";

// The Labour & set prices picker (was the price list; Materials part 5
// step 4): search, Labour / Set prices, starred items on top, tap to add.
// Used by the quote screen, an invoice's lines and the take-off. Materials
// have their own picker (Materials).
import { useEffect, useState } from "react";
import { Boxes, Plus, Star } from "lucide-react";
import { Badge, Button, SearchInput, Segmented, Sheet, SheetContent, api, cn, pickerLines } from "@grid/ui";
import { PickerGroupHeading, splitFavourites } from "@grid/block-materials/components";

/** A Labour & set prices item as GET /api/quotes/items gives it (prices ex tax). */
export interface PriceItemJson {
  id: string;
  kind: "LABOUR" | "SET";
  name: string;
  unit: string;
  cost: number | null;
  sell: number;
  taxCodeId: string | null;
  /** Starred: shown first (shared by the business). */
  favourite: boolean;
}

/** A Labour & set prices item's kind as a quote line's: labour, or (set prices) other, never marked up. */
export const lineKindOf = (item: Pick<PriceItemJson, "kind">): "LABOUR" | null => (item.kind === "LABOUR" ? "LABOUR" : null);

/** A tax code the picker shows prices with: its id and rate (0.1 for GST). */
export interface PickerTaxCode {
  id: string;
  rate: number;
}

export function PriceBookPicker({
  open,
  choosing,
  onOpenChange,
  onPick,
  includesTax,
  codes,
  money,
  onMaterialsInstead,
}: {
  /** Picking the item a take-off number becomes, rather than adding lines. */
  choosing?: boolean;
  /** While choosing: go back to picking a material. */
  onMaterialsInstead?: () => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (item: PriceItemJson) => void;
  includesTax: boolean;
  codes: PickerTaxCode[];
  money: (cents: number) => string;
}) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<"ALL" | "LABOUR" | "SET">("ALL");
  const [items, setItems] = useState<PriceItemJson[] | null>(null);
  const [added, setAdded] = useState<string[]>([]);
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      if (kind !== "ALL") params.set("kind", kind);
      api<PriceItemJson[]>(`/quotes/items?${params}`)
        .then(setItems)
        .catch(() => setItems([]));
    }, 200);
    return () => clearTimeout(timer);
  }, [open, query, kind]);
  useEffect(() => {
    if (!open) setAdded([]);
  }, [open]);
  const shown = (item: PriceItemJson) => {
    const rate = codes.find((code) => code.id === item.taxCodeId)?.rate ?? 0;
    return money(Math.round((includesTax ? item.sell * (1 + rate) : item.sell) * 100));
  };
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title={choosing ? "Pick a labour rate or set price" : "Labour & set prices"} description={choosing ? "What this icon number is priced as on the quote." : "Tap to add. Change the quantity after."}>
        <div className="flex flex-col gap-3 px-2">
          {choosing && onMaterialsInstead && (
            <Button variant="outline" onClick={onMaterialsInstead}>
              <Boxes /> Pick a material instead
            </Button>
          )}
          <SearchInput label="Search labour and set prices" placeholder="Search" value={query} onChange={(event) => setQuery(event.target.value)} />
          <Segmented
            label="Kind"
            value={kind}
            onChange={setKind}
            items={[
              { value: "ALL", label: "All" },
              { value: "LABOUR", label: "Labour" },
              { value: "SET", label: "Set prices" },
            ]}
          />
          {(() => {
            // Starred items in their own group on top.
            const { favourites, others } = splitFavourites(items ?? []);
            const itemRow = (item: PriceItemJson) => (
              <li key={item.id} className="flex items-center">
                <button
                  type="button"
                  onClick={() => (onPick(item), setAdded((currentAdded) => [...currentAdded, item.id]))}
                  className="flex min-h-touch-lg min-w-0 flex-1 items-center gap-3 px-3 py-2 text-left hover:bg-hover active:bg-hover"
                >
                  {item.favourite && <Star aria-label="Starred" className="size-4 shrink-0 fill-current text-warning" />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{item.name}</span>
                    <span className="block text-sm text-muted-foreground">
                      {item.kind === "LABOUR" ? "Labour" : "Set price"} · {shown(item)} / {item.unit}
                    </span>
                  </span>
                  {added.includes(item.id) ? <Badge variant="success">Added{added.filter((addedId) => addedId === item.id).length > 1 ? ` ×${added.filter((addedId) => addedId === item.id).length}` : ""}</Badge> : <Plus className="size-5 text-primary" />}
                </button>
              </li>
            );
            return (
              <>
                {favourites.length > 0 && (
                  <>
                    <PickerGroupHeading favourites>Starred</PickerGroupHeading>
                    <ul className={cn("rounded-lg border", pickerLines)}>{favourites.map(itemRow)}</ul>
                  </>
                )}
                {(others.length > 0 || items?.length === 0) && (
                  <>
                    {favourites.length > 0 && <PickerGroupHeading>{kind === "LABOUR" ? "All labour" : kind === "SET" ? "All set prices" : "All items"}</PickerGroupHeading>}
                    <ul className={cn("rounded-lg border", pickerLines)}>
                      {others.map(itemRow)}
                      {items?.length === 0 && (
                        <li className="px-3 py-4 text-sm text-muted-foreground">
                          {query ? "Nothing matches." : "Nothing here yet."} <a className="font-semibold underline" href="/quotes/price-list">Add labour and set prices</a>
                        </li>
                      )}
                    </ul>
                  </>
                )}
              </>
            );
          })()}
          <Button onClick={() => onOpenChange(false)}>Done</Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

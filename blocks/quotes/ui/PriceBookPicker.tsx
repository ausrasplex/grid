"use client";

// The price list picker: search, Labour / Materials, Favourites on top, tap
// to add. Used by the quote screen and, since Dec 2026, by an invoice's
// lines (Add from price list), so materials go on invoices the same way.
import { useEffect, useState } from "react";
import { Plus, Star } from "lucide-react";
import { Badge, Button, SearchInput, Segmented, Sheet, SheetContent, api, cn, pickerLines } from "@grid/ui";
import { FavouriteStar, PickerGroupHeading, splitFavourites, useStarred } from "@grid/block-materials/components";

/** A price list item as GET /api/quotes/items gives it (prices ex tax). */
export interface PriceItemJson {
  id: string;
  kind: "LABOUR" | "MATERIAL";
  name: string;
  unit: string;
  cost: number | null;
  sell: number;
  taxCodeId: string | null;
  brand: string | null;
  /** A material item: the person's own Favourite in Materials. Labour: the price list's star. */
  favourite: boolean;
  materialId: string | null;
  /** The material's category (category markups, docs/materials-block.md §8). */
  categoryId?: string | null;
}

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
}: {
  /** Picking the item a take-off number becomes, rather than adding lines. */
  choosing?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (item: PriceItemJson) => void;
  includesTax: boolean;
  codes: PickerTaxCode[];
  money: (cents: number) => string;
}) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<"ALL" | "LABOUR" | "MATERIAL">("ALL");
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
  // A material's star is keyed by the item here (one row per item).
  const { isStarred, setStarred } = useStarred(items);
  const shown = (item: PriceItemJson) => {
    const rate = codes.find((code) => code.id === item.taxCodeId)?.rate ?? 0;
    return money(Math.round((includesTax ? item.sell * (1 + rate) : item.sell) * 100));
  };
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title={choosing ? "Pick the item" : "Add from price list"} description={choosing ? "What this icon number is priced as on the quote." : "Tap to add. Change the quantity after."}>
        <div className="flex flex-col gap-3 px-2">
          <SearchInput label="Search the price list" placeholder="Search" value={query} onChange={(event) => setQuery(event.target.value)} />
          <Segmented
            label="Kind"
            value={kind}
            onChange={setKind}
            items={[
              { value: "ALL", label: "All" },
              { value: "LABOUR", label: "Labour" },
              { value: "MATERIAL", label: "Materials" },
            ]}
          />
          {(() => {
            // The person's Favourites in their own group on top (docs/materials-block.md §7).
            const { favourites, others } = splitFavourites(items ?? []);
            const itemRow = (item: PriceItemJson) => (
              <li key={item.id} className="flex items-center">
                <button
                  type="button"
                  onClick={() => (onPick(item), setAdded((currentAdded) => [...currentAdded, item.id]))}
                  className="flex min-h-touch-lg min-w-0 flex-1 items-center gap-3 px-3 py-2 text-left hover:bg-hover active:bg-hover"
                >
                  {!item.materialId && item.favourite && <Star aria-label="Favourite" className="size-4 shrink-0 fill-current text-warning" />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{item.name}</span>
                    <span className="block text-sm text-muted-foreground">
                      {item.kind === "LABOUR" ? "Labour" : "Material"} · {shown(item)} / {item.unit}{item.brand ? ` · ${item.brand}` : ""}
                    </span>
                  </span>
                  {added.includes(item.id) ? <Badge variant="success">Added{added.filter((addedId) => addedId === item.id).length > 1 ? ` ×${added.filter((addedId) => addedId === item.id).length}` : ""}</Badge> : <Plus className="size-5 text-primary" />}
                </button>
                {item.materialId && <FavouriteStar materialId={item.materialId} favourite={isStarred(item)} onChange={(favourite) => setStarred(item.id, favourite)} />}
              </li>
            );
            return (
              <>
                {favourites.length > 0 && (
                  <>
                    <PickerGroupHeading favourites>Favourites</PickerGroupHeading>
                    <ul className={cn("rounded-lg border", pickerLines)}>{favourites.map(itemRow)}</ul>
                  </>
                )}
                {(others.length > 0 || items?.length === 0) && (
                  <>
                    {favourites.length > 0 && <PickerGroupHeading>{kind === "LABOUR" ? "All labour" : kind === "MATERIAL" ? "All materials" : "All items"}</PickerGroupHeading>}
                    <ul className={cn("rounded-lg border", pickerLines)}>
                      {others.map(itemRow)}
                      {items?.length === 0 && (
                        <li className="px-3 py-4 text-sm text-muted-foreground">
                          {query ? "Nothing matches." : "Your price list is empty."} <a className="font-semibold underline" href="/quotes/price-list">Set up your price list</a>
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

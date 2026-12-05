"use client";

// Pick a material from the list (the price list's material items, the job's
// handover list). The person's Favourites sit in their own group at the top
// (docs/materials-block.md §7). "Add a new material…" opens the material form
// with what was typed.
import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Badge, Button, EmptyState, List, SearchInput, Sheet, SheetContent, api } from "@grid/ui";
import { materialMeta } from "../words";
import { MaterialSheet } from "./MaterialSheet";
import { MaterialPicture, type MaterialJson } from "./shared";
import { FAVOURITE_HINT, FavouriteStar, PickerGroupHeading, splitFavourites, useStarred } from "./Favourites";

export function MaterialPicker({
  title = "Pick a material",
  canAdd,
  onPick,
  onClose,
  added,
  description,
  action,
}: {
  title?: string;
  /** A line under the title ("What this icon number is priced as on the quote."). */
  description?: string;
  /** One more button under the search (the take-off's "Labour or set price instead"). */
  action?: { label: string; onClick: () => void };
  /** How many of each material were added while it's open (a quote's Add materials stays open): shows "Added ×2". */
  added?: Record<string, number>;
  /** Can make new materials (materials.manage). */
  canAdd: boolean;
  onPick: (material: MaterialJson) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<MaterialJson[] | null>(null);
  const [adding, setAdding] = useState<Partial<MaterialJson> | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      params.set("favourites", "first");
      void api<MaterialJson[]>(`/materials?${params}`)
        .then(setRows)
        .catch(() => setRows([]));
    }, 200);
    return () => clearTimeout(timer);
  }, [query]);

  const { favourites, others } = splitFavourites(rows ?? []);
  const { isStarred, setStarred } = useStarred(rows);
  const pickRow = (row: MaterialJson) => (
    <li key={row.id} className="flex items-center">
      <button type="button" onClick={() => onPick(row)} className="flex min-h-touch-lg min-w-0 flex-1 items-center gap-3 px-2 py-2 text-left hover:bg-hover active:bg-hover">
        <MaterialPicture material={row} className="size-10" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{row.name}</span>
          <span className="block truncate text-sm text-muted-foreground">{[row.itemType, materialMeta(row)].filter(Boolean).join(" · ") || "No details yet"}</span>
        </span>
        {added?.[row.id] ? <Badge variant="success">Added{added[row.id]! > 1 ? ` ×${added[row.id]}` : ""}</Badge> : added ? <Plus className="size-5 shrink-0 text-primary" aria-hidden /> : null}
      </button>
      <FavouriteStar materialId={row.id} favourite={isStarred(row)} onChange={(favourite) => setStarred(row.id, favourite)} />
    </li>
  );

  if (adding) {
    return (
      <MaterialSheet
        material={adding}
        onClose={() => setAdding(null)}
        onSaved={(saved) => (saved.removed ? setAdding(null) : onPick(saved))}
        onOpen={(existing) => onPick(existing)}
      />
    );
  }
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent desktop="dialog" title={title} description={description}>
        <div className="flex flex-col gap-3 px-2">
          <SearchInput label="Search materials" placeholder="Name, type, brand, model or finish" value={query} onChange={(event) => setQuery(event.target.value)} autoFocus />
          {action && (
            <Button variant="outline" onClick={action.onClick}>
              {action.label}
            </Button>
          )}
          {canAdd && (
            <Button variant="outline" onClick={() => setAdding({ name: query.trim() })}>
              <Plus aria-hidden /> Add a new material…
            </Button>
          )}
          {rows && rows.length === 0 ? (
            <EmptyState padded={false} title={query ? "Nothing matches" : "No materials yet"}>{canAdd ? "Add it as a new material." : "Ask an Owner or Foreman to add it."}</EmptyState>
          ) : (
            rows && (
              <>
                {favourites.length > 0 && (
                  <>
                    <PickerGroupHeading favourites>Favourites</PickerGroupHeading>
                    <List>{favourites.map(pickRow)}</List>
                  </>
                )}
                {others.length > 0 && (
                  <>
                    {favourites.length > 0 ? <PickerGroupHeading>All materials</PickerGroupHeading> : !query && <p className="px-1 text-sm text-muted-foreground">{FAVOURITE_HINT}</p>}
                    <List>{others.map(pickRow)}</List>
                  </>
                )}
              </>
            )
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

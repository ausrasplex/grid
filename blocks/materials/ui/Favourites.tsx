"use client";

// Each person's own Favourite materials (docs/materials-block.md §7): a star
// button for any row, and the "Favourites" / "All materials" headings every
// picker uses, so a quote, a job's materials and a Kit all look the same.
import { useEffect, useState, type ReactNode } from "react";
import { Star } from "lucide-react";
import { api, cn, groupLabel } from "@grid/ui";
import { splitFavourites } from "../favourites";

/** Star or un-star a material for the signed-in person. */
export async function saveFavourite(materialId: string, favourite: boolean): Promise<void> {
  await api(`/materials/${materialId}/favourite`, { method: favourite ? "PUT" : "DELETE" });
}

/**
 * The star on a row. Tapping it stars or un-stars the material without
 * picking it. Changes straight away, and goes back if saving fails.
 */
export function FavouriteStar({
  materialId,
  favourite,
  onChange,
  className,
}: {
  materialId: string;
  favourite: boolean;
  /** After it's saved: the new value. */
  onChange?: (favourite: boolean) => void;
  className?: string;
}) {
  const [starred, setStarred] = useState(favourite);
  const [saving, setSaving] = useState(false);
  useEffect(() => setStarred(favourite), [favourite]);

  const toggle = async () => {
    if (saving) return;
    const next = !starred;
    setStarred(next);
    setSaving(true);
    try {
      await saveFavourite(materialId, next);
      onChange?.(next);
    } catch {
      setStarred(!next);
    } finally {
      setSaving(false);
    }
  };

  return (
    <button
      type="button"
      aria-pressed={starred}
      aria-label={starred ? "Remove from Favourites" : "Add to Favourites"}
      title={starred ? "Remove from Favourites" : "Add to Favourites"}
      onClick={(event) => {
        // The row behind it picks the material: the star only stars it.
        event.stopPropagation();
        event.preventDefault();
        void toggle();
      }}
      className={cn("flex size-touch shrink-0 items-center justify-center rounded-md hover:bg-hover active:bg-hover", className)}
    >
      <Star className={cn("size-5", starred ? "fill-current text-warning" : "text-muted-foreground")} aria-hidden />
    </button>
  );
}

export { splitFavourites };

/** A heading above a picker's group: "Favourites" with a star, or "All materials". */
export function PickerGroupHeading({ favourites = false, children }: { favourites?: boolean; children: ReactNode }) {
  return (
    <p className={cn(groupLabel, "flex items-center gap-1.5 px-1 pt-1")}>
      {favourites && <Star className="size-3.5 fill-current text-warning" aria-hidden />}
      {children}
    </p>
  );
}

/** The first time someone sees a picker with no Favourites. */
export const FAVOURITE_HINT = "Tap ☆ to keep a material at the top.";

/**
 * Remembers which rows were Favourites when the list loaded, so a row you
 * un-star while picking stays where it is (it doesn't jump under your finger)
 * until the list loads again.
 */
export function useStarred<T extends { id: string; favourite?: boolean }>(rows: T[] | null) {
  const [changed, setChanged] = useState<Record<string, boolean>>({});
  useEffect(() => setChanged({}), [rows]);
  return {
    /** The star as it is now (after any taps). */
    isStarred: (row: T) => changed[row.id] ?? !!row.favourite,
    setStarred: (id: string, favourite: boolean) => setChanged((current) => ({ ...current, [id]: favourite })),
  };
}

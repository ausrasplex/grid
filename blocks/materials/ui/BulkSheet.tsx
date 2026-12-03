"use client";

// Change the brand and/or category of many materials at once (docs/materials-block.md §6,
// "Bulk changes"): the ticked ones, or every one matching the Materials list's filters.
import { useState } from "react";
import { Alert, Button, Field, FormActions, SelectField, Sheet, SheetContent, api, useAction } from "@grid/ui";
import type { BrandJson, CategoryJson } from "./shared";

/** Which materials: the ticked ones, or all that match the list's filters. */
export type BulkTarget = { ids: string[]; count: number; filter?: undefined } | { filter: Record<string, string>; count: number; ids?: undefined };

const KEEP = "__keep";
const NEW = "__new";
const CLEAR = "__clear";

type BulkField = { mode: "keep" } | { mode: "set"; id: string } | { mode: "new"; name: string; parentId: string | null } | { mode: "clear" };

const pickedField = (choice: string, newName: string, parentId: string | null = null): BulkField =>
  choice === KEEP ? { mode: "keep" } : choice === CLEAR ? { mode: "clear" } : choice === NEW ? { mode: "new", name: newName.trim(), parentId } : { mode: "set", id: choice };

export function BulkSheet({
  target,
  brands,
  categories,
  onClose,
  onDone,
}: {
  target: BulkTarget;
  brands: Pick<BrandJson, "id" | "name">[];
  categories: CategoryJson[];
  onClose: () => void;
  /** Saved: a line saying what changed. */
  onDone: (message: string) => void;
}) {
  const [brandChoice, setBrandChoice] = useState(KEEP);
  const [newBrand, setNewBrand] = useState("");
  const [categoryChoice, setCategoryChoice] = useState(KEEP);
  const [newCategory, setNewCategory] = useState("");
  const [newCategoryUnder, setNewCategoryUnder] = useState("");
  const action = useAction();
  const count = target.count.toLocaleString("en-AU");
  const nothing = brandChoice === KEEP && categoryChoice === KEEP;

  const save = () =>
    action.run(async () => {
      const brand = pickedField(brandChoice, newBrand);
      const category = pickedField(categoryChoice, newCategory, newCategoryUnder || null);
      if (brand.mode === "new" && !brand.name) throw new Error("Give the new brand a name.");
      if (category.mode === "new" && !category.name) throw new Error("Give the new category a name.");
      const result = await api<{ changed: number; brand: string | null; category: string | null }>("/materials/bulk", {
        body: { ...(target.ids ? { ids: target.ids } : { filter: target.filter }), brand, category },
      });
      const parts = [
        brand.mode !== "keep" && (result.brand ? `brand ${result.brand}` : "no brand"),
        category.mode !== "keep" && (result.category ? `category ${result.category}` : "no category"),
      ].filter(Boolean);
      onDone(`${result.changed.toLocaleString("en-AU")} ${result.changed === 1 ? "material" : "materials"} now ${result.changed === 1 ? "has" : "have"} ${parts.join(" and ")}.`);
    });

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent desktop="dialog" title={`Change ${count} ${target.count === 1 ? "material" : "materials"}`}>
        <form
          className="flex flex-col gap-3 px-2"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <p className="text-sm text-muted-foreground">{target.ids ? "The materials you ticked." : "Every material that matches your search and filters, including ones further down than the list shows."} Only what you pick here changes.</p>
          <SelectField
            label="Brand"
            value={brandChoice}
            onChange={(event) => setBrandChoice(event.target.value)}
            options={[
              { value: KEEP, label: "Leave as it is" },
              { value: NEW, label: "A new brand…" },
              ...brands.map((brand) => ({ value: brand.id, label: brand.name })),
              { value: CLEAR, label: "No brand" },
            ]}
          />
          {brandChoice === NEW && <Field label="New brand" placeholder="e.g. Zip" value={newBrand} onChange={(event) => setNewBrand(event.target.value)} required autoFocus />}
          <SelectField
            label="Category"
            value={categoryChoice}
            onChange={(event) => setCategoryChoice(event.target.value)}
            options={[
              { value: KEEP, label: "Leave as it is" },
              { value: NEW, label: "A new category…" },
              ...categories.map((category) => ({ value: category.id, label: category.path })),
              { value: CLEAR, label: "No category" },
            ]}
          />
          {categoryChoice === NEW && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="New category" placeholder="e.g. Boiling water units" value={newCategory} onChange={(event) => setNewCategory(event.target.value)} required />
              <SelectField
                label="Sits under"
                value={newCategoryUnder}
                onChange={(event) => setNewCategoryUnder(event.target.value)}
                options={[{ value: "", label: "Nothing: a top category" }, ...categories.filter((category) => !category.parentId).map((category) => ({ value: category.id, label: category.name }))]}
              />
            </div>
          )}
          <Alert variant="error">{action.error}</Alert>
          <FormActions>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="lg" disabled={action.busy || nothing}>
              {action.busy ? "Changing…" : `Change ${count}`}
            </Button>
          </FormActions>
        </form>
      </SheetContent>
    </Sheet>
  );
}

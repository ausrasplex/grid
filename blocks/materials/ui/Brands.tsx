"use client";

// Brands (Clipsal, HPM, Beacon Lighting…). Settings › Brands at /brands
// (docs/materials-block.md "Brands page"): every make with its logo, the
// maker's website and support details, and how many materials use it.
// Materials, the price list and assets all pick from this one list. The
// chips here filter the Materials list and the price list by brand.
import { useEffect, useMemo, useState } from "react";
import { MoreHorizontal, Pencil, Plus, Tag, Trash2 } from "lucide-react";
import { capitalWords } from "@grid/core";
import {
  ActionButton,
  Alert,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EditablePicture,
  EmptyState,
  Field,
  List,
  ListRow,
  PageHeader,
  Scroller,
  SearchInput,
  Section,
  Sheet,
  SheetContent,
  Stack,
  TapRow,
  api,
  buttonVariants,
  cn,
  sendPicture,
  useAction,
} from "@grid/ui";
import { BrandLogo, type BrandJson } from "./shared";

/** "ALL", "none" (without a brand) or a brand's id. */
export type BrandFilter = string;

/** Brand chips to filter a list by. "Edit" goes to Settings › Brands. */
export function BrandChips({
  brands,
  value,
  onChange,
  manageHref,
  counts = true,
  bare = false,
}: {
  brands: Pick<BrandJson, "id" | "name" | "materials">[];
  value: BrandFilter;
  onChange: (value: BrandFilter) => void;
  /** Shown as an "Edit" link when given. */
  manageHref?: string;
  /** Show how many materials each brand has. */
  counts?: boolean;
  /** Just the chips, without the Brands card (inside the Materials list's Filters). */
  bare?: boolean;
}) {
  // No brands yet: nothing to filter by. They're added on Settings › Brands, or while adding a material.
  if (!brands.length) return null;
  const chips: { value: BrandFilter; label: string; count?: number }[] = [
    { value: "ALL", label: "All brands" },
    // Up front, so it's in reach with hundreds of brands from a supplier's file.
    { value: "none", label: "No brand" },
    ...brands.map((brand) => ({ value: brand.id, label: brand.name, count: counts ? brand.materials : undefined })),
  ];
  const chipRow = (
    <Scroller axis="x" className={cn("flex gap-2", !bare && "px-4 pb-4 sm:px-6")} role="group" aria-label="Filter by brand">
      {chips.map((chip) => (
        <button
          key={chip.value}
          type="button"
          aria-pressed={chip.value === value}
          onClick={() => onChange(chip.value)}
          className={cn(
            "flex h-touch shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-semibold whitespace-nowrap transition-colors",
            chip.value === value ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground",
          )}
        >
          {chip.label}
          {chip.count !== undefined && <span className={cn("text-xs", chip.value === value ? "opacity-80" : "text-muted-foreground")}>{chip.count}</span>}
        </button>
      ))}
    </Scroller>
  );
  if (bare) return chipRow;
  return (
    <Section
      title="Brands"
      actions={
        manageHref && (
          <a href={manageHref} aria-label="Edit brands" className={buttonVariants({ variant: "outline" })}>
            <Pencil aria-hidden /> Edit
          </a>
        )
      }
      flush
    >
      {chipRow}
    </Section>
  );
}

/** "makita.com.au/support". */
export function host(link: string) {
  try {
    const url = new URL(link);
    return (url.hostname + url.pathname).replace(/^www\./, "").replace(/\/$/, "");
  } catch {
    return link;
  }
}

const countWords = (count: number) => `${count} ${count === 1 ? "material" : "materials"}`;

/** Settings › Brands. */
export function BrandsPage({ initial, canManage }: { initial: BrandJson[]; canManage: boolean }) {
  const [brands, setBrands] = useState(initial);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<BrandJson | "new" | null>(null);
  const action = useAction();

  const reload = async () => setBrands(await api<BrandJson[]>("/materials/brands"));
  const shown = useMemo(() => {
    const words = query.trim().toLowerCase();
    return words ? brands.filter((brand) => brand.name.toLowerCase().includes(words)) : brands;
  }, [brands, query]);

  const remove = async (brand: BrandJson) => {
    const question = brand.materials
      ? `Remove ${brand.name}? Its ${brand.materials} ${brand.materials === 1 ? "material stays" : "materials stay"} in the list, without a brand.`
      : `Remove ${brand.name}?`;
    if (!confirm(question)) return;
    const result = await action.run(() => api(`/materials/brands/${brand.id}`, { method: "DELETE" }));
    if (result) await reload();
  };

  const meta = (brand: BrandJson) => [countWords(brand.materials), brand.website ? host(brand.website) : null].filter(Boolean).join(" · ");

  return (
    <>
      <PageHeader
        title="Brands"
        meta={`${brands.length} ${brands.length === 1 ? "brand" : "brands"}`}
        subtitle="The makes you buy and use, with their logo and support details. Materials, the price list and assets all pick from this list."
        actions={canManage && <ActionButton icon={<Plus />} label="Add" aria-label="Add a brand" onClick={() => setOpen("new")} />}
      />
      <Stack>
        {brands.length > 8 && <SearchInput label="Search brands" placeholder="Brand name" value={query} onChange={(event) => setQuery(event.target.value)} />}
        <Alert variant="error">{action.error}</Alert>
        <Section flush>
          {shown.length === 0 ? (
            <EmptyState
              title={query ? "No brands match that" : "No brands yet"}
              icon={<Tag />}
              action={
                !query &&
                canManage && (
                  <Button variant="outline" onClick={() => setOpen("new")}>
                    <Plus /> Add
                  </Button>
                )
              }
            >
              {!query && "Add the makes you buy (Clipsal, HPM, Beacon Lighting…). A brand typed on a material or an asset is added here too."}
            </EmptyState>
          ) : (
            <List>
              {shown.map((brand) =>
                canManage ? (
                  <TapRow
                    key={brand.id}
                    leading={<BrandLogo brand={brand} />}
                    title={brand.name}
                    meta={meta(brand)}
                    onClick={() => setOpen(brand)}
                    menu={
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" aria-label={`Options for ${brand.name}`}>
                            <MoreHorizontal />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent>
                          <DropdownMenuItem onSelect={() => setOpen(brand)}>
                            <Pencil /> Edit
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem variant="destructive" disabled={action.busy} onSelect={() => void remove(brand)}>
                            <Trash2 /> Remove
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    }
                  />
                ) : (
                  <ListRow
                    key={brand.id}
                    title={
                      <span className="flex items-center gap-3">
                        <BrandLogo brand={brand} />
                        {brand.name}
                      </span>
                    }
                    meta={meta(brand)}
                  />
                ),
              )}
            </List>
          )}
        </Section>
      </Stack>
      {open && (
        <BrandSheet
          brand={open === "new" ? null : open}
          onClose={() => setOpen(null)}
          onSaved={async () => {
            setOpen(null);
            await reload();
          }}
        />
      )}
    </>
  );
}

/** Add or change a brand: its logo, name and the maker's details, saved together. */
function BrandSheet({ brand, onClose, onSaved }: { brand: BrandJson | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const [form, setForm] = useState({
    name: brand?.name ?? "",
    website: brand?.website ?? "",
    supportUrl: brand?.supportUrl ?? "",
    supportPhone: brand?.supportPhone ?? "",
    supportEmail: brand?.supportEmail ?? "",
    notes: brand?.notes ?? "",
  });
  // The logo is sent after the brand is saved, so a new brand can have one too.
  const [logo, setLogo] = useState<{ file: File | null; preview: string | null } | null>(null);
  const action = useAction();
  const set = (changes: Partial<typeof form>) => setForm((current) => ({ ...current, ...changes }));

  useEffect(() => () => void (logo?.preview && URL.revokeObjectURL(logo.preview)), [logo]);

  const save = () =>
    action.run(async () => {
      const saved = await api<{ id: string }>(brand ? `/materials/brands/${brand.id}/details` : "/materials/brands/details", {
        method: brand ? "PUT" : "POST",
        body: form,
      });
      if (logo) await sendPicture(`/pictures/brand/${saved.id}`, logo.file);
      await onSaved();
    });

  const shownLogo = logo ? logo.preview : (brand?.logoUrl ?? null);

  return (
    <Sheet open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <SheetContent
        title={brand ? `Edit ${brand.name}` : "New brand"}
        description="Shown on every material and asset of this make."
        footer={
          <>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button disabled={action.busy || !form.name.trim()} onClick={() => void save()}>
              Save
            </Button>
          </>
        }
      >
        <form
          className="flex flex-col gap-4 px-2"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <div className="flex items-center gap-4">
            <EditablePicture
              name={form.name || "Brand"}
              src={shownLogo}
              canRemove={!!shownLogo}
              busy={action.busy}
              onPick={(file) => setLogo({ file, preview: URL.createObjectURL(file) })}
              onRemove={() => setLogo({ file: null, preview: null })}
              className="size-20"
            />
            <p className="text-sm text-muted-foreground">The maker&apos;s logo. Any picture will do; it&apos;s kept whole in a square.</p>
          </div>
          <Field
            label="Name"
            placeholder="e.g. Clipsal"
            value={form.name}
            onChange={(event) => set({ name: event.target.value })}
            onBlur={() => set({ name: capitalWords(form.name) })}
            autoFocus={!brand}
            required
          />
          <Field label="Website" inputMode="url" autoCapitalize="none" placeholder="clipsal.com" value={form.website} onChange={(event) => set({ website: event.target.value })} />
          <Field
            label="Support site"
            inputMode="url"
            autoCapitalize="none"
            placeholder="clipsal.com/support"
            hint="Their support, manuals or warranty-claim page."
            value={form.supportUrl}
            onChange={(event) => set({ supportUrl: event.target.value })}
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Support phone" inputMode="tel" placeholder="1300 …" value={form.supportPhone} onChange={(event) => set({ supportPhone: event.target.value })} />
            <Field label="Support email" inputMode="email" autoCapitalize="none" value={form.supportEmail} onChange={(event) => set({ supportEmail: event.target.value })} />
          </div>
          <label className="flex flex-col gap-2 text-sm font-medium lg:max-w-2xl">
            Notes (optional)
            <textarea
              rows={3}
              value={form.notes}
              placeholder="Account number, rep's name, warranty registration…"
              onChange={(event) => set({ notes: event.target.value })}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-base font-normal"
            />
          </label>
          <Alert variant="error">{action.error}</Alert>
          {/* Enter in a box saves. */}
          <button type="submit" hidden />
        </form>
      </SheetContent>
    </Sheet>
  );
}

"use client";

// Add or change one of your own tools, laid out like Docket's Add Item
// drawer and Company Assets' form: a panel from the right on a computer or
// tablet, a sheet from the bottom on a phone, with Cancel and Save pinned.
// Name, category and photo first; then Make and model, Dates and warranty
// (with +1, +2, +3, +5 years), Value, and the Parts and Service switches.
import { useRef, useState } from "react";
import { Camera, X } from "lucide-react";
import { Alert, Button, Field, Label, SelectField, Sheet, SheetContent, Switch, api, cn, useAction } from "@grid/ui";
import { WORKER_ASSET_CATEGORIES } from "../categories";
import { photoUrl } from "./format";
import { MakeField } from "./MakeField";
import { TextArea, uploadFile, type AssetJson } from "./shared";

/** One photo: take or pick one, with a cross to take it off. */
export function PhotoPicker({
  fileId,
  onChange,
  onError,
  onBusy,
  label = "Photo",
}: {
  fileId: string | null;
  onChange: (fileId: string | null) => void;
  onError: (message: string | null) => void;
  /** Told while the photo uploads, so the form waits before saving. */
  onBusy?: (busy: boolean) => void;
  label?: string;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusyHere] = useState(false);
  const setBusy = (value: boolean) => (setBusyHere(value), onBusy?.(value));
  return (
    <div className="flex flex-col gap-2">
      <Label>{label}</Label>
      <div className="flex gap-2">
        {fileId ? (
          <div className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photoUrl(fileId, "thumb")} alt="" className="size-24 rounded-lg object-cover" />
            <button type="button" onClick={() => onChange(null)} className="absolute -top-2 -right-2 flex size-touch items-center justify-center rounded-full bg-card shadow" aria-label="Take the photo off">
              <X className="size-4" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => picker.current?.click()}
            className="flex size-24 flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-input bg-muted/40 text-sm text-muted-foreground hover:bg-hover"
          >
            <Camera className="size-5" />
            {busy ? "Uploading…" : "Add photo"}
          </button>
        )}
        <input
          ref={picker}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={async (event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            setBusy(true);
            onError(null);
            try {
              onChange(await uploadFile(file));
            } catch (failure) {
              onError((failure as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        />
      </div>
    </div>
  );
}

/** A switch with a bold line and an explanation under it (Docket's Track Servicing / Track Parts boxes). */
export function SwitchBox({ title, detail, checked, disabled, onChange }: { title: string; detail: string; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className={cn("flex min-h-touch-lg shrink-0 items-center gap-3 rounded-xl bg-muted px-3.5 py-3", disabled ? "cursor-not-allowed" : "cursor-pointer")}>
      <Switch checked={checked} disabled={disabled} onCheckedChange={onChange} />
      <span className="flex flex-col gap-0.5">
        <b className="text-sm">{title}</b>
        <span className="text-xs text-muted-foreground">{detail}</span>
      </span>
    </label>
  );
}

function SubHeading({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="flex flex-col gap-0.5 pt-2">
      <h3 className="font-semibold">{title}</h3>
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
    </div>
  );
}

const plusYears = (from: string, years: number) => {
  const date = new Date(`${from}T00:00:00Z`);
  date.setUTCFullYear(date.getUTCFullYear() + years);
  return date.toISOString().slice(0, 10);
};

export function AssetForm({ asset, startName = "", onClose, onSaved }: { asset: AssetJson | null; startName?: string; onClose: () => void; onSaved: (saved: { id: string }) => void }) {
  const [form, setForm] = useState({
    name: asset?.name ?? startName,
    category: asset?.category ?? "power-tools",
    make: asset?.make ?? "",
    model: asset?.model ?? "",
    serial: asset?.serial ?? "",
    productUrl: asset?.productUrl ?? "",
    store: asset?.store ?? "",
    purchasedOn: asset?.purchasedOn ?? "",
    warrantyEndsOn: asset?.warrantyEndsOn ?? "",
    purchasePrice: asset?.purchasePrice ?? "",
    replacementValue: asset?.replacementValue ?? "",
    notes: asset?.notes ?? "",
    partsEnabled: asset?.partsEnabled ?? false,
    serviceEnabled: asset?.serviceEnabled ?? false,
  });
  const [photo, setPhoto] = useState<string | null>(asset?.photoFileId ?? null);
  const [uploading, setUploading] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const action = useAction();
  const set = (changes: Partial<typeof form>) => setForm((current) => ({ ...current, ...changes }));
  const parts = asset?.partCount ?? 0;
  const priceLocked = !!asset?.replacementFromPrices;

  const save = () =>
    void action.run(async () => {
      const body = { ...form, purchasedOn: form.purchasedOn || null, warrantyEndsOn: form.warrantyEndsOn || null, photoFileId: photo };
      onSaved(await (asset ? api<{ id: string }>(`/workerassets/${asset.id}`, { method: "PUT", body }) : api<{ id: string }>("/workerassets", { body })));
    });

  /** Warranty end from the date bought plus so many years. */
  const addYears = (years: number) => {
    if (!form.purchasedOn) return setHint("Add the date it was bought first");
    setHint(null);
    set({ warrantyEndsOn: plusYears(form.purchasedOn, years) });
  };

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        title={asset ? "Edit tool" : "Add tool"}
        description={asset ? undefined : "One of your own tools or a piece of your gear."}
        footer={
          <>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button disabled={action.busy || uploading || !form.name.trim()} onClick={save}>
              {uploading ? "Uploading…" : action.busy ? "Saving…" : asset ? "Save" : "Add tool"}
            </Button>
          </>
        }
      >
        <form
          className="flex flex-col gap-4 px-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!uploading) save();
          }}
        >
          <Field label="Name" placeholder="e.g. 18V hammer drill kit" value={form.name} onChange={(event) => set({ name: event.target.value })} required autoFocus={!asset} />
          <SelectField label="Category" value={form.category} onChange={(event) => set({ category: event.target.value })} options={WORKER_ASSET_CATEGORIES.map((category) => ({ value: category.id, label: category.name }))} />
          <PhotoPicker fileId={photo} onChange={setPhoto} onError={action.setError} onBusy={setUploading} />

          <SubHeading title="Make and model" />
          <MakeField value={form.make} onChange={(make) => set({ make })} />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Model" placeholder="e.g. DHP486" value={form.model} onChange={(event) => set({ model: event.target.value })} />
            <Field label="Serial" value={form.serial} onChange={(event) => set({ serial: event.target.value })} />
          </div>
          <Field label="Product page (optional)" inputMode="url" placeholder="makita.com.au/products/…" value={form.productUrl} onChange={(event) => set({ productUrl: event.target.value })} hint="This exact model on the maker's site." />
          <Field label="Where bought" placeholder="e.g. Total Tools, Middy's" value={form.store} onChange={(event) => set({ store: event.target.value })} />

          <SubHeading title="Dates and warranty" />
          <Field label="Bought" type="date" value={form.purchasedOn} onChange={(event) => set({ purchasedOn: event.target.value })} />
          <Field label="Warranty ends" type="date" value={form.warrantyEndsOn} onChange={(event) => set({ warrantyEndsOn: event.target.value })} />
          <div className="-mt-2 flex flex-wrap gap-2">
            {[1, 2, 3, 5].map((years) => (
              <Button key={years} type="button" variant="outline" onClick={() => addYears(years)}>
                +{years} year{years > 1 ? "s" : ""}
              </Button>
            ))}
          </div>
          {hint && <p className="-mt-2 text-sm font-medium text-muted-foreground">{hint}</p>}

          <SubHeading title="Value" hint="For your own insurance. Only you see it." />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Price paid" inputMode="decimal" placeholder="$" value={form.purchasePrice} onChange={(event) => set({ purchasePrice: event.target.value })} />
            <Field
              label="Replacement cost"
              inputMode="decimal"
              placeholder="$"
              value={form.replacementValue}
              disabled={priceLocked}
              hint={priceLocked ? "Follows the cheapest tracked price." : undefined}
              onChange={(event) => set({ replacementValue: event.target.value })}
            />
          </div>

          <SubHeading title="Sections" />
          <SwitchBox
            title="Track parts"
            detail={parts ? `Stays on while it has ${parts === 1 ? "a part" : `${parts} parts`}. Remove them first to turn this off.` : "Shows Parts, for the batteries, charger and case that come with it, each with its own serial and warranty."}
            checked={form.partsEnabled || parts > 0}
            disabled={parts > 0}
            onChange={(partsEnabled) => set({ partsEnabled })}
          />
          <SwitchBox title="Track test & tag and servicing" detail="Shows Service, for your own test & tag reminders and a log of when it was done. Leave it off for gear that never needs it." checked={form.serviceEnabled} onChange={(serviceEnabled) => set({ serviceEnabled })} />
          <TextArea id="worker-asset-notes" label="Notes (optional)" value={form.notes} onChange={(notes) => set({ notes })} placeholder="Blade sizes, settings, quirks" />
          <Alert variant="error">{action.error}</Alert>
        </form>
      </SheetContent>
    </Sheet>
  );
}

"use client";

// Parts on a tool's page (Docket's Parts): the batteries, charger and case
// that come with a drill, each with its own make, model, serial, warranty
// and photo. Edit and Remove are in each one's ⋯ menu.
import { useState } from "react";
import { MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { Alert, Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, Field, Section, Sheet, SheetContent, api, useAction } from "@grid/ui";
import { PhotoPicker } from "./AssetForm";
import { MakeField } from "./MakeField";
import { AssetTile, Chip, TextArea, WARRANTY_TONE, type WarrantyJson } from "./shared";

export interface PartJson {
  id: string;
  name: string;
  make: string | null;
  model: string | null;
  serial: string | null;
  warrantyEndsOn: string | null;
  warranty: WarrantyJson;
  photoFileId: string | null;
  notes: string | null;
}

const PART_NAMES = ["Battery", "Charger", "Case", "Bag", "Blade", "Bit set", "Lead", "Probe", "Adaptor"];

export function PartForm({ assetId, part, defaultMake = "", onClose }: { assetId: string; part: PartJson | null; defaultMake?: string; onClose: () => void }) {
  const [form, setForm] = useState({
    name: part?.name ?? "",
    make: part?.make ?? defaultMake,
    model: part?.model ?? "",
    serial: part?.serial ?? "",
    warrantyEndsOn: part?.warrantyEndsOn ?? "",
    notes: part?.notes ?? "",
  });
  const [photo, setPhoto] = useState<string | null>(part?.photoFileId ?? null);
  const [uploading, setUploading] = useState(false);
  const action = useAction();
  const set = (changes: Partial<typeof form>) => setForm((current) => ({ ...current, ...changes }));
  const save = () =>
    void action.run(async () => {
      const body = { ...form, warrantyEndsOn: form.warrantyEndsOn || null, photoFileId: photo };
      await (part ? api(`/workerassets/${assetId}/parts/${part.id}`, { method: "PUT", body }) : api(`/workerassets/${assetId}/parts`, { body }));
      window.location.reload();
    });
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        title={part ? `Edit ${part.name}` : "Add part"}
        description={part ? undefined : "Something that comes with it and has its own serial or warranty: a battery, the charger, the case."}
        footer={
          <>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button disabled={action.busy || uploading || !form.name.trim()} onClick={save}>
              {uploading ? "Uploading…" : action.busy ? "Saving…" : part ? "Save" : "Add part"}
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
          <Field label="Name" placeholder="e.g. Battery" list="worker-part-names" value={form.name} onChange={(event) => set({ name: event.target.value })} required autoFocus />
          <datalist id="worker-part-names">
            {PART_NAMES.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          <MakeField value={form.make} onChange={(make) => set({ make })} />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Model" placeholder="e.g. BL1850B" value={form.model} onChange={(event) => set({ model: event.target.value })} />
            <Field label="Serial" value={form.serial} onChange={(event) => set({ serial: event.target.value })} />
          </div>
          <Field label="Warranty ends" type="date" value={form.warrantyEndsOn} onChange={(event) => set({ warrantyEndsOn: event.target.value })} />
          <PhotoPicker fileId={photo} onChange={setPhoto} onError={action.setError} onBusy={setUploading} />
          <TextArea id="worker-part-notes" label="Notes (optional)" rows={2} value={form.notes} onChange={(notes) => set({ notes })} />
          <Alert variant="error">{action.error}</Alert>
        </form>
      </SheetContent>
    </Sheet>
  );
}

export function PartsCard({ assetId, defaultMake, parts }: { assetId: string; defaultMake: string; parts: PartJson[] }) {
  const [editing, setEditing] = useState<PartJson | "new" | null>(null);
  const action = useAction();
  return (
    <Section title="Parts" description="What comes with it, each with its own serial and warranty.">
      <div className="flex flex-col">
        {parts.length === 0 && <p className="py-2 text-sm text-muted-foreground">No parts yet.</p>}
        {parts.map((part) => (
          <div key={part.id} className="flex items-center gap-3 border-t py-3 first:border-t-0">
            <AssetTile icon="package" part photoFileId={part.photoFileId} className="size-11" />
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="truncate font-bold">{part.name}</span>
              <span className="truncate text-xs font-medium text-muted-foreground">{[[part.make, part.model].filter(Boolean).join(" "), part.serial ? `SN ${part.serial}` : null].filter(Boolean).join(" · ") || "No details yet"}</span>
              {part.warranty.tone !== "none" && (
                <span>
                  <Chip tone={WARRANTY_TONE[part.warranty.tone]}>{part.warranty.text}</Chip>
                </span>
              )}
            </span>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label={`Options for ${part.name}`}>
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-48">
                <DropdownMenuItem onSelect={() => setEditing(part)}>
                  <Pencil /> Edit
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => {
                    if (!window.confirm(`Remove ${part.name}, with its photo and documents?`)) return;
                    void action.run(async () => (await api(`/workerassets/${assetId}/parts/${part.id}`, { method: "DELETE" }), window.location.reload()));
                  }}
                >
                  <Trash2 /> Remove
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ))}
        <Button variant="outline" className="mt-1 self-start" onClick={() => setEditing("new")}>
          <Plus /> Add part
        </Button>
        <Alert variant="error">{action.error}</Alert>
      </div>
      {editing && <PartForm assetId={assetId} part={editing === "new" ? null : editing} defaultMake={defaultMake} onClose={() => setEditing(null)} />}
    </Section>
  );
}

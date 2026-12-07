"use client";

// The controls the template editor draws for each kind of field (select,
// toggle, number, text with placeholders, colour, picture), and the
// placeholder picker. Field lists come from the server (element meta).

import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Braces, ImagePlus, Search, X } from "lucide-react";
import { Alert, Button, Input, Label, NativeSelect, Sheet, SheetContent, Switch, cn } from "@grid/ui";
import { contrastRatio, resolveColour } from "../content";
import type { FieldDef, PlaceholderDef, RichDoc } from "../types";
import { FontField } from "./FontField";
import { RichTextField } from "./RichTextField";

export interface Palette {
  accent: string;
  text: string;
  muted: string;
}

// ---------------------------------------------------------------------
// Placeholders
// ---------------------------------------------------------------------

export function PlaceholderPicker({
  open,
  onOpenChange,
  placeholders,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  placeholders: PlaceholderDef[];
  onPick: (name: string) => void;
}) {
  const [search, setSearch] = useState("");
  const shown = useMemo(() => {
    const words = search.trim().toLowerCase();
    return placeholders.filter((placeholder) => !words || `${placeholder.name} ${placeholder.description} ${placeholder.group}`.toLowerCase().includes(words));
  }, [placeholders, search]);
  const groups = [...new Set(shown.map((placeholder) => placeholder.group))];
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" title="Add a placeholder" description="It's filled in with the real details on each document.">
        <div className="flex flex-col gap-3 px-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input autoFocus value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search: client, total, date…" className="pl-9" aria-label="Search placeholders" />
          </div>
          {groups.map((group) => (
            <div key={group}>
              <p className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{group}</p>
              <ul className="flex flex-col">
                {shown
                  .filter((placeholder) => placeholder.group === group)
                  .map((placeholder) => (
                    <li key={placeholder.name}>
                      <button
                        type="button"
                        className="flex min-h-touch w-full flex-col items-start rounded-lg px-2 py-1.5 text-left hover:bg-hover"
                        onClick={() => {
                          onPick(placeholder.name);
                          onOpenChange(false);
                          setSearch("");
                        }}
                      >
                        <span className="font-mono text-sm font-semibold">{`{${placeholder.name}}`}</span>
                        <span className="text-sm text-muted-foreground">
                          {placeholder.description}
                          {placeholder.sample ? ` · e.g. ${placeholder.sample}` : ""}
                        </span>
                      </button>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
          {!shown.length && <p className="px-2 text-sm text-muted-foreground">No placeholder matches that.</p>}
          <p className="px-2 text-xs text-muted-foreground">
            Add a fallback for when it&apos;s empty with a bar: {"{client_contact_name|Sir/Madam}"}. Format dates with {'{quote_date|date:"d MMMM yyyy"}'}, and change case with |upper, |lower or |title.
          </p>
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** Plain text (one line or several) with a button to add placeholders where the cursor is. */
export function TextWithPlaceholders({
  label,
  hint,
  value,
  onChange,
  multiline,
  placeholder,
  placeholders,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
  placeholder?: string;
  placeholders: PlaceholderDef[];
}) {
  const id = useId();
  const input = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const [picking, setPicking] = useState(false);
  const insert = (name: string) => {
    const element = input.current;
    const start = element?.selectionStart ?? value.length;
    const end = element?.selectionEnd ?? value.length;
    const text = `{${name}}`;
    onChange(value.slice(0, start) + text + value.slice(end));
    requestAnimationFrame(() => {
      element?.focus();
      element?.setSelectionRange(start + text.length, start + text.length);
    });
  };
  const className = "w-full rounded-md border border-input bg-card px-3 py-2 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring md:text-sm";
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id}>{label}</Label>
        <button type="button" onClick={() => setPicking(true)} className="inline-flex min-h-9 items-center gap-1 rounded-md px-2 text-xs font-semibold text-muted-foreground hover:bg-hover hover:text-foreground" aria-label={`Add a placeholder to ${label}`}>
          <Braces className="size-3.5" /> Placeholder
        </button>
      </div>
      {multiline ? (
        <textarea id={id} ref={input} rows={Math.min(8, Math.max(3, value.split("\n").length + 1))} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} className={className} />
      ) : (
        <input id={id} ref={input} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} className={cn(className, "h-touch py-0")} />
      )}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      <PlaceholderPicker open={picking} onOpenChange={setPicking} placeholders={placeholders} onPick={insert} />
    </div>
  );
}

// ---------------------------------------------------------------------
// Colours
// ---------------------------------------------------------------------

const SWATCHES: { value: string; label: string }[] = [
  { value: "theme:accent", label: "Branding colour" },
  { value: "theme:text", label: "Text" },
  { value: "theme:muted", label: "Grey" },
  { value: "theme:light", label: "Light grey" },
  { value: "theme:white", label: "White" },
];

export function ColourField({ label, value, onChange, palette, inheritLabel = "None" }: { label: string; value: string; onChange: (value: string) => void; palette: Palette; inheritLabel?: string }) {
  const custom = value.startsWith("#");
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => onChange("")}
          aria-pressed={value === ""}
          className={cn("inline-flex h-9 items-center rounded-full border px-3 text-xs font-semibold", value === "" ? "border-primary bg-primary/10" : "hover:bg-hover")}
        >
          {inheritLabel}
        </button>
        {SWATCHES.map((swatch) => (
          <button
            key={swatch.value}
            type="button"
            title={swatch.label}
            aria-label={swatch.label}
            aria-pressed={value === swatch.value}
            onClick={() => onChange(swatch.value)}
            className={cn("size-9 rounded-full border-2", value === swatch.value ? "border-primary ring-2 ring-primary/40" : "border-border")}
            style={{ background: resolveColour(swatch.value, palette) }}
          />
        ))}
        <label className={cn("relative inline-flex size-9 cursor-pointer items-center justify-center overflow-hidden rounded-full border-2", custom ? "border-primary ring-2 ring-primary/40" : "border-border")} title="Pick any colour">
          <span className="sr-only">Pick any colour</span>
          <span className="absolute inset-0" style={{ background: custom ? value : "conic-gradient(red, yellow, lime, aqua, blue, magenta, red)" }} />
          <input type="color" value={custom ? value : "#000000"} onChange={(event) => onChange(event.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
        </label>
      </div>
    </fieldset>
  );
}

/** "Hard to read" when text and background are too close (below 4.5:1). */
export function ContrastWarning({ text, background, palette }: { text: string; background: string; palette: Palette }) {
  const textColour = resolveColour(text, palette) ?? palette.text;
  const backgroundColour = resolveColour(background, palette) ?? "#ffffff";
  const ratio = contrastRatio(textColour, backgroundColour);
  if (ratio >= 4.5) return null;
  return <Alert>Hard to read: the text and background colours are too close ({ratio.toFixed(1)}:1, aim for 4.5:1 or more).</Alert>;
}

// ---------------------------------------------------------------------
// Pictures
// ---------------------------------------------------------------------

export function ImageField({ label, value, onChange, hasLogo }: { label: string; value: string; onChange: (value: string) => void; hasLogo: boolean }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1.5 text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap items-center gap-2">
        <div className="paper flex h-16 w-24 items-center justify-center overflow-hidden rounded-md border bg-white">
          {value === "logo" ? (
            hasLogo ? <span className="text-xs text-neutral-600">Your logo</span> : <span className="px-1 text-center text-xs text-neutral-500">No logo yet</span>
          ) : value ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/api/files/${value}?v=thumb`} alt="" className="max-h-full max-w-full object-contain" />
          ) : (
            <span className="text-xs text-neutral-500">None</span>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button type="button" size="sm" variant={value === "logo" ? "default" : "outline"} onClick={() => onChange("logo")}>
            Logo
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => fileInput.current?.click()}>
            <ImagePlus /> {busy ? "Uploading…" : "Upload"}
          </Button>
          {value && (
            <Button type="button" size="sm" variant="ghost" onClick={() => onChange("")}>
              <X /> None
            </Button>
          )}
        </div>
      </div>
      <input
        ref={fileInput}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={async (event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          setBusy(true);
          setError(null);
          try {
            const form = new FormData();
            form.append("file", file, file.name);
            const response = await fetch("/api/files", { method: "POST", body: form });
            const data = await response.json();
            if (!response.ok) throw new Error(data?.error?.message ?? "Upload failed");
            onChange(data.id);
          } catch (failure) {
            setError((failure as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      />
      {error && <Alert variant="error">{error}</Alert>}
    </fieldset>
  );
}

// ---------------------------------------------------------------------
// Any field
// ---------------------------------------------------------------------

export function FieldControl({
  field,
  value,
  onChange,
  placeholders,
  palette,
  hasLogo,
}: {
  field: FieldDef;
  value: unknown;
  onChange: (value: unknown) => void;
  placeholders: PlaceholderDef[];
  palette: Palette;
  hasLogo: boolean;
}): ReactNode {
  const id = useId();
  switch (field.kind) {
    case "font":
      return <FontField label={field.label} value={typeof value === "string" ? value : field.default} onChange={onChange} inheritLabel="Template's font" />;
    case "select":
      return (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={id}>{field.label}</Label>
          <NativeSelect id={id} value={String(value ?? field.default)} onChange={(event) => onChange(event.target.value)} options={field.choices} />
          {field.hint && <p className="text-xs text-muted-foreground">{field.hint}</p>}
        </div>
      );
    case "multi": {
      const chosen = new Set(Array.isArray(value) ? (value as string[]) : field.default);
      return (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-sm font-medium">{field.label}</legend>
          <div className="flex flex-wrap gap-1.5">
            {field.choices.map((choice) => {
              const on = chosen.has(choice.value);
              return (
                <button
                  key={choice.value}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onChange(field.choices.map((option) => option.value).filter((option) => (option === choice.value ? !on : chosen.has(option))))}
                  className={cn("inline-flex min-h-9 items-center rounded-full border px-3 text-sm", on ? "border-primary bg-primary text-primary-foreground" : "hover:bg-hover")}
                >
                  {choice.label}
                </button>
              );
            })}
          </div>
          {field.hint && <p className="text-xs text-muted-foreground">{field.hint}</p>}
        </fieldset>
      );
    }
    case "toggle":
      return (
        <label className="flex min-h-touch items-center justify-between gap-3" htmlFor={id}>
          <span className="text-sm font-medium">{field.label}</span>
          <Switch id={id} checked={value === undefined ? field.default : !!value} onCheckedChange={(checked) => onChange(checked)} />
        </label>
      );
    case "number": {
      const number = typeof value === "number" ? value : field.default;
      return (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={id}>{field.label}</Label>
            <span className="text-xs text-muted-foreground tabular-nums">
              {number}
              {field.unit ? ` ${field.unit}` : ""}
            </span>
          </div>
          <input id={id} type="range" min={field.min} max={field.max} step={field.step ?? 1} value={number} onChange={(event) => onChange(Number(event.target.value))} className="h-touch w-full accent-[var(--color-primary)]" />
          {field.hint && <p className="text-xs text-muted-foreground">{field.hint}</p>}
        </div>
      );
    }
    case "text":
      return <TextWithPlaceholders label={field.label} hint={field.hint} value={String(value ?? field.default)} onChange={onChange} multiline={field.multiline} placeholder={field.placeholder} placeholders={placeholders} />;
    case "richtext":
      return <RichTextField label={field.label} value={(value as RichDoc) ?? field.default} onChange={onChange} placeholders={placeholders} palette={palette} />;
    case "color":
      return <ColourField label={field.label} value={String(value ?? field.default)} onChange={onChange} palette={palette} />;
    case "image":
      return <ImageField label={field.label} value={String(value ?? field.default)} onChange={onChange} hasLogo={hasLogo} />;
  }
}

/** Fields a showIf rule hides (another field doesn't have one of the listed values). */
export function visibleFields(fields: FieldDef[], values: Record<string, unknown>): FieldDef[] {
  return fields.filter((field) => !field.showIf || field.showIf.values.includes((values[field.showIf.key] ?? fields.find((other) => other.key === field.showIf!.key)?.default) as string | boolean));
}

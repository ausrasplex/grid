"use client";

// What the My Assets screens get from the server, as JSON, and small
// pieces they share: the tool's square picture, chips, uploads, downloads.
import type { ReactNode } from "react";
import {
  BatteryCharging,
  Briefcase,
  Construction,
  Drill,
  Gauge,
  Hammer,
  HardHat,
  Lamp,
  Package,
  Plug,
  Puzzle,
  Ruler,
  Smartphone,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { Label, cn } from "@grid/ui";
import { photoUrl } from "./format";

export type DueTone = "ok" | "soon" | "overdue" | "none";
export interface DueJson {
  tone: DueTone;
  text: string;
  dueOn: string | null;
}

export interface WarrantyJson {
  tone: "ok" | "soon" | "expired" | "none";
  text: string;
}

export interface AssetJson {
  id: string;
  number: number;
  name: string;
  category: string;
  categoryName: string;
  categoryIcon: string;
  make: string | null;
  model: string | null;
  serial: string | null;
  productUrl: string | null;
  store: string | null;
  purchasedOn: string | null;
  warrantyEndsOn: string | null;
  warranty: WarrantyJson;
  purchasePrice: string | null;
  replacementValue: string | null;
  replacementFromPrices: boolean;
  photoFileId: string | null;
  notes: string | null;
  partsEnabled: boolean;
  serviceEnabled: boolean;
  docSetId: string | null;
  tagCode: string;
  lentTo: string | null;
  lentOn: string | null;
  lentDueBack: string | null;
  loan: { text: string; late: boolean } | null;
  serviceDue: DueJson | null;
  archived: boolean;
  partCount: number;
  createdAt: string;
}

const ICONS: Record<string, LucideIcon> = {
  drill: Drill,
  "battery-charging": BatteryCharging,
  hammer: Hammer,
  gauge: Gauge,
  plug: Plug,
  construction: Construction,
  "hard-hat": HardHat,
  lamp: Lamp,
  ruler: Ruler,
  briefcase: Briefcase,
  smartphone: Smartphone,
  package: Package,
  wrench: Wrench,
};

/** The three tile colours, picked from the icon so a category keeps its colour (as Company Assets does). */
const TONES = ["bg-tile-1", "bg-tile-2", "bg-tile-3"];
const toneFor = (key: string) => TONES[[...key].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % TONES.length]!;

/** A tool's square: its photo when it has one, otherwise its category's picture. */
export function AssetTile({ icon, photoFileId, part, className }: { icon: string; photoFileId?: string | null; part?: boolean; className?: string }) {
  const box = cn("flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl", className);
  // eslint-disable-next-line @next/next/no-img-element
  if (photoFileId) return <img src={photoUrl(photoFileId, "thumb")} alt="" className={cn(box, "bg-muted object-cover")} />;
  const Icon = part ? Puzzle : (ICONS[icon] ?? Wrench);
  return (
    <span aria-hidden className={cn(box, part ? "bg-muted" : toneFor(icon), "text-tile-foreground")}>
      <Icon className="size-1/2" />
    </span>
  );
}

/** Chip colours: fine, coming up, late, nothing set. */
export const TONE: Record<DueTone | "plain", string> = {
  ok: "bg-success/15 text-success",
  soon: "bg-warning/20 text-foreground",
  overdue: "bg-destructive/15 text-destructive",
  none: "bg-muted text-muted-foreground",
  plain: "bg-muted text-foreground",
};

/** Warranty tones as chip tones. */
export const WARRANTY_TONE = { ok: "ok", soon: "soon", expired: "overdue", none: "none" } as const;

/** A small rounded label on a card or row: "Test due in 12 days", "Lent to Dave". */
export function Chip({ tone = "plain", className, children, title }: { tone?: keyof typeof TONE; className?: string; children: ReactNode; title?: string }) {
  return (
    <span title={title} className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold [&_svg]:size-3.5", TONE[tone], className)}>
      {children}
    </span>
  );
}

/** A round pick-one-or-more button: filled when on. */
export function Pill({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn("flex min-h-touch items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition-colors [&_svg]:size-4", on ? "bg-primary text-primary-foreground" : "border border-input bg-card hover:bg-muted")}
    >
      {children}
    </button>
  );
}

/** A labelled box for longer text (notes). */
export function TextArea({ id, label, value, onChange, rows = 3, placeholder, hint }: { id: string; label: string; value: string; onChange: (value: string) => void; rows?: number; placeholder?: string; hint?: string }) {
  return (
    <div className="flex flex-col gap-2 lg:max-w-2xl">
      <Label htmlFor={id}>{label}</Label>
      <textarea id={id} rows={rows} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} className="rounded-lg border border-input bg-card px-3 py-2 text-base" />
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** A tick box with its words, a full touch target. */
export function Tick({ checked, onChange, children }: { checked: boolean; onChange: (checked: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex min-h-touch items-center gap-3">
      <input type="checkbox" className="size-5 accent-[var(--color-primary)]" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

/** Sends a photo or PDF to /api/files as your own file (?for=me: kept with you, not on a business); returns its id. */
export async function uploadFile(file: File): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  const response = await fetch("/api/files?for=me", { method: "POST", body: form, credentials: "same-origin" });
  const body = (await response.json().catch(() => null)) as { id?: string; error?: { message?: string } } | null;
  if (!response.ok || !body?.id) throw new Error(body?.error?.message ?? "Couldn't upload the file");
  return body.id;
}

/** Fetches a PDF and saves it: a download, not a new tab (a new tab leaves the installed app). */
export async function download(href: string, filename: string) {
  const response = await fetch(href, { credentials: "same-origin" });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error?.message ?? "Couldn't make the PDF");
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Today's date as "2026-11-26", on this phone. */
export const todayHere = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

// Bits the report screens share. No "use client": server pages use them too.
import { Label, cn } from "@grid/ui";

/** Severity colours are theme colours, never raw ones (docs/visual-style.md). */
export const SEVERITY_DOT: Record<string, string> = {
  RED: "bg-destructive",
  // The theme has no orange, so Amber is made from its red and warning colours (they follow the theme).
  AMBER: "bg-[color-mix(in_oklab,var(--color-destructive)_55%,var(--color-warning))]",
  YELLOW: "bg-primary",
  BLUE: "bg-info",
  GREEN: "bg-success",
  GREY: "bg-muted-foreground",
};

export const SEVERITY_COLOUR_NAMES: Record<string, string> = {
  RED: "Red",
  AMBER: "Amber",
  YELLOW: "Yellow",
  BLUE: "Blue",
  GREEN: "Green",
  GREY: "Grey",
};

/** A Severity tag: a coloured dot and the name. */
export function SeverityTag({ name, colour, className }: { name: string; colour: string; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-0.5 text-sm font-semibold", className)}>
      <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", SEVERITY_DOT[colour] ?? SEVERITY_DOT.GREY)} />
      {name}
    </span>
  );
}

/** A Draft or Issued chip for a report. */
export function StatusChip({ status, revision }: { status: "DRAFT" | "ISSUED"; revision: string | null }) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-sm font-semibold", status === "ISSUED" ? "bg-success/20 text-foreground" : "bg-muted text-muted-foreground")}>
      {status === "ISSUED" ? `Issued${revision ? ` · Rev ${revision}` : ""}` : revision ? `Draft · Rev ${revision}` : "Draft"}
    </span>
  );
}

/** "11 Dec 2026" from "2026-12-11". */
export function dayLabel(day: string): string {
  return new Date(`${day}T00:00:00`).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
}

/** A multi-line text box like the other forms' (Assets' notes). */
export function TextBox({
  id,
  label,
  value,
  onChange,
  rows = 4,
  placeholder,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  placeholder?: string;
  hint?: string;
}) {
  return (
    <div className="flex flex-col gap-2 lg:max-w-2xl">
      <Label htmlFor={id}>{label}</Label>
      <textarea id={id} rows={rows} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} className="rounded-lg border border-input bg-card px-3 py-2 text-base" />
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
    </div>
  );
}

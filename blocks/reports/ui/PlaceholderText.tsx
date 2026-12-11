"use client";

// Writing with {placeholders} (docs/reports-block.md "Placeholders"): the
// Insert list shows every placeholder with what it says on this report, and
// "Shows as" shows the words filled in, as they'll be on the PDF.

import { useMemo, useRef, useState } from "react";
import { Braces, ChevronDown } from "lucide-react";
import type { PlaceholderValues } from "@grid/block-templates/types";
import { fillText } from "@grid/block-templates/placeholders";
import { Button, Label, Scroller, cn } from "@grid/ui";
import { TEXT_PLACEHOLDERS, fillReportText, misplacedPlaceholders } from "../text-placeholders";

const GROUPS = ["Site", "Job and report", "Client", "You and your business", "This item"] as const;

/** One placeholder's value as words, for the list. */
function shownValue(name: string, values: PlaceholderValues): string {
  return fillText(`{${name}}`, values).replace(/\n/g, " · ");
}

/** "Shows as" under a box, once it has a placeholder in it. */
export function PlaceholderPreview({ text, values, inItem }: { text: string; values: PlaceholderValues; inItem: boolean }) {
  if (!text.includes("{")) return null;
  const filled = fillReportText(text, values);
  const misplaced = misplacedPlaceholders(text, inItem);
  const known = new Set(TEXT_PLACEHOLDERS.map((placeholder) => placeholder.name));
  const unknown = [...new Set([...text.matchAll(/\{([a-z][a-z0-9_]*)/g)].map((match) => match[1]!).filter((name) => !known.has(name)))];
  return (
    <div className="flex flex-col gap-1 rounded-lg bg-muted/50 px-3 py-2 text-sm lg:max-w-2xl">
      <span className="text-xs font-medium text-muted-foreground">Shows as</span>
      <p className="whitespace-pre-wrap">{filled || <span className="text-muted-foreground">(nothing)</span>}</p>
      {misplaced.length > 0 && <p className="text-xs text-muted-foreground">{misplaced.map((name) => `{${name}}`).join(", ")} only work in an item's title and notes.</p>}
      {unknown.length > 0 && <p className="text-xs text-warning">Grid doesn't know {unknown.map((name) => `{${name}}`).join(", ")}: check the spelling, or pick from Insert.</p>}
    </div>
  );
}

/** The Insert list. Tapping one puts it where the cursor is. */
function PlaceholderList({ values, inItem, onPick }: { values: PlaceholderValues; inItem: boolean; onPick: (name: string) => void }) {
  const [search, setSearch] = useState("");
  const shown = useMemo(() => {
    const words = search.trim().toLowerCase();
    return TEXT_PLACEHOLDERS.filter((placeholder) => (inItem || !placeholder.itemOnly) && (!words || `${placeholder.name} ${placeholder.description}`.toLowerCase().includes(words)));
  }, [search, inItem]);
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-input bg-card p-2">
      <input
        type="search"
        aria-label="Search placeholders"
        placeholder="Search, e.g. suburb or client"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        className="h-touch rounded-md border border-input bg-background px-3 text-base"
      />
      <Scroller className="max-h-72">
        {GROUPS.map((group) => {
          const inGroup = shown.filter((placeholder) => placeholder.group === group);
          if (!inGroup.length) return null;
          return (
            <div key={group} className="flex flex-col">
              <span className="px-2 pt-2 pb-1 text-xs font-semibold text-muted-foreground uppercase">{group}</span>
              {inGroup.map((placeholder) => {
                const value = shownValue(placeholder.name, values);
                return (
                  <button
                    key={placeholder.name}
                    type="button"
                    onClick={() => onPick(placeholder.name)}
                    className="flex min-h-touch flex-col items-start rounded-md px-2 py-1.5 text-left hover:bg-hover"
                  >
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      <code className="text-sm font-semibold text-primary">{`{${placeholder.name}}`}</code>
                      <span className="text-sm">{placeholder.description}</span>
                    </span>
                    <span className={cn("line-clamp-1 text-xs", value ? "text-muted-foreground" : "text-muted-foreground/70 italic")}>
                      {value ? `Here: ${value}` : placeholder.itemOnly && !value ? `e.g. ${placeholder.example}` : "Empty on this report"}
                    </span>
                  </button>
                );
              })}
            </div>
          );
        })}
        {!shown.length && <p className="px-2 py-3 text-sm text-muted-foreground">No placeholders match.</p>}
      </Scroller>
      <p className="px-2 text-xs text-muted-foreground">
        Empty ones show nothing. Add words for when it's empty after a bar: {"{client_first_name|there}"}.
      </p>
    </div>
  );
}

/** A writing box that takes placeholders. */
export function PlaceholderTextBox({
  id,
  label,
  value,
  onChange,
  values,
  inItem = false,
  rows = 4,
  placeholder,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  values: PlaceholderValues;
  inItem?: boolean;
  rows?: number;
  placeholder?: string;
  hint?: string;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  const [open, setOpen] = useState(false);
  const insert = (name: string) => {
    const element = box.current;
    const start = element?.selectionStart ?? value.length;
    const end = element?.selectionEnd ?? value.length;
    const text = `{${name}}`;
    onChange(value.slice(0, start) + text + value.slice(end));
    setOpen(false);
    requestAnimationFrame(() => {
      element?.focus();
      element?.setSelectionRange(start + text.length, start + text.length);
    });
  };
  return (
    <div className="flex flex-col gap-2 lg:max-w-2xl">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id}>{label}</Label>
        <Button type="button" variant="ghost" size="sm" aria-expanded={open} onClick={() => setOpen((current) => !current)}>
          <Braces className="size-4" /> Insert <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
        </Button>
      </div>
      {open && <PlaceholderList values={values} inItem={inItem} onPick={insert} />}
      <textarea ref={box} id={id} rows={rows} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} className="rounded-lg border border-input bg-card px-3 py-2 text-base" />
      <PlaceholderPreview text={value} values={values} inItem={inItem} />
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
    </div>
  );
}

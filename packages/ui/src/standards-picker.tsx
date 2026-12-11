"use client";

// Standards on lines and items (docs/standards-block.md "Quote lines, Kits,
// invoices and the Checklist"): StandardsPicker searches every Standards
// library the business has on (GET /api/lookup/standards) and hands back the
// clause picked, with its details to copy; LineStandards shows them as small
// "As per AS/NZS 3000:2018 Cl 3.7.2" lines, with × to take one off.
import { useState } from "react";
import { Plus, X } from "lucide-react";
import { lineStandardText, type LineStandard } from "@grid/core";
import { Badge } from "./components/badge";
import { Button } from "./components/button";
import { SearchInput } from "./controls";
import { cn } from "./lib/utils";

interface FoundClause {
  reference: string;
  bookTitle: string;
  code: string;
  version: string;
  clause: string;
  clauseHeading: string | null;
  sourceBlockId: string;
  openUrl: string;
  jobEdition?: boolean;
  superseded?: boolean;
}

/** The clause found, as it's kept on a line or item. */
export const standardFromFound = (clause: FoundClause): LineStandard => ({
  sourceBlockId: clause.sourceBlockId,
  sourceReference: clause.reference,
  code: clause.code,
  version: clause.version,
  bookTitle: clause.bookTitle,
  clause: clause.clause,
  heading: clause.clauseHeading,
});

const clauseText = (clause: string) => (/^\d/.test(clause) ? `Cl ${clause}` : clause);

/**
 * "Add a Standard": a button that opens a search, then the results. The
 * job's editions come first when `jobId` is given. Already-picked clauses are greyed.
 */
export function StandardsPicker({ jobId, picked, onPick, label = "Add a Standard" }: { jobId?: string | null; picked: LineStandard[]; onPick: (standard: LineStandard) => void; label?: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [found, setFound] = useState<FoundClause[] | null>(null);
  const taken = new Set(picked.map((standard) => `${standard.sourceBlockId}:${standard.sourceReference}`));

  const search = (value: string) => {
    setText(value);
    if (!value.trim()) return setFound(null);
    const query = new URLSearchParams({ text: value.trim() });
    if (jobId) query.set("job", jobId);
    void fetch(`/api/lookup/standards?${query}`)
      .then((response) => (response.ok ? (response.json() as Promise<FoundClause[]>) : []))
      .then(setFound)
      .catch(() => setFound([]));
  };

  if (!open) {
    return (
      <div>
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(true)}>
          <Plus className="size-4" /> {label}
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2 rounded-lg bg-muted/40 p-2">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <SearchInput label="Search Standards" placeholder="Search clauses, e.g. 3.7.2 or RCD" value={text} autoFocus onChange={(event) => search(event.target.value)} />
        </div>
        <Button type="button" variant="ghost" size="icon" aria-label="Close the search" onClick={() => (setOpen(false), setText(""), setFound(null))}>
          <X className="size-4" />
        </Button>
      </div>
      {found &&
        (found.length === 0 ? (
          <p className="px-2 py-2 text-sm text-muted-foreground">
            Nothing matches. Add clauses to your books in{" "}
            <a href="/standards" className="font-medium text-primary hover:underline">
              Standards
            </a>
            .
          </p>
        ) : (
          <ul className="flex flex-col">
            {found.map((clause) => {
              const isTaken = taken.has(`${clause.sourceBlockId}:${clause.reference}`);
              return (
                <li key={`${clause.sourceBlockId}:${clause.reference}`}>
                  <button
                    type="button"
                    disabled={isTaken}
                    className={cn("flex min-h-touch w-full items-center gap-3 rounded-md px-2 py-2 text-left hover:bg-hover", isTaken && "opacity-50")}
                    onClick={() => {
                      onPick(standardFromFound(clause));
                      setOpen(false);
                      setText("");
                      setFound(null);
                    }}
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="break-words">
                        <span className="font-semibold">{clauseText(clause.clause)}</span> {clause.clauseHeading}
                      </span>
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                        {clause.version ? `${clause.code}:${clause.version}` : clause.code}
                        {clause.bookTitle ? ` ${clause.bookTitle}` : ""}
                        {clause.jobEdition && <Badge variant="outline">This job</Badge>}
                        {clause.superseded && <Badge variant="outline">Superseded</Badge>}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ))}
    </div>
  );
}

/** The Standards on a line or item: "As per AS/NZS 3000:2018 Cl 3.7.2", each with × when `onRemove` is given. */
export function LineStandards({ standards, onRemove, className }: { standards: LineStandard[]; onRemove?: (standard: LineStandard) => void; className?: string }) {
  if (!standards.length) return null;
  return (
    <ul className={cn("flex flex-col gap-1", className)}>
      {standards.map((standard) => (
        <li key={`${standard.sourceBlockId}:${standard.sourceReference || standard.code}:${standard.clause}`} className="flex items-center gap-2 text-sm text-muted-foreground">
          <span className="min-w-0 flex-1 break-words" title={standard.heading ?? undefined}>
            {standard.sourceBlockId === "standards" && standard.sourceReference ? (
              <a href={`/standards/clause/${standard.sourceReference}`} className="hover:underline">
                {lineStandardText(standard)}
              </a>
            ) : (
              lineStandardText(standard)
            )}
          </span>
          {onRemove && (
            <button type="button" aria-label={`Take ${lineStandardText(standard)} off`} className="inline-flex size-8 shrink-0 items-center justify-center rounded-md hover:bg-hover" onClick={() => onRemove(standard)}>
              <X className="size-4" />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

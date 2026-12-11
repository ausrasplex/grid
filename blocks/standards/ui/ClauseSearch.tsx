"use client";

// Search the clause index (docs/standards-block.md "Search"): type a number
// ("3.7.2", "Table 3.1") or words from a heading ("overload"). From a job,
// the job's editions come first. Results either open the clause or, with
// `onPick`, are handed back (linking to a Note, adding to a report).
import { useEffect, useState } from "react";
import { Badge, SearchInput, api, cn, rowLines } from "@grid/ui";
import type { ClauseKind } from "../clause-text";

export interface ClauseHit {
  clauseId: string;
  bookId: string;
  bookTitle: string;
  code: string;
  version: string;
  name: string;
  kind: ClauseKind;
  number: string;
  heading: string;
  label: string;
  page: string | null;
  jobEdition: boolean;
  superseded: boolean;
}

export function ClauseSearch({
  jobId,
  onPick,
  placeholder = "Search clauses, e.g. 3.7.2 or RCD",
  autoFocus = false,
  exclude = [],
}: {
  jobId?: string | null;
  onPick?: (hit: ClauseHit) => void;
  placeholder?: string;
  autoFocus?: boolean;
  /** Clauses already picked: shown greyed. */
  exclude?: string[];
}) {
  const [text, setText] = useState("");
  const [hits, setHits] = useState<ClauseHit[] | null>(null);

  useEffect(() => {
    const words = text.trim();
    if (!words) {
      setHits(null);
      return;
    }
    let stale = false;
    const timer = setTimeout(() => {
      const query = new URLSearchParams({ text: words });
      if (jobId) query.set("job", jobId);
      api<ClauseHit[]>(`/standards/search?${query}`)
        .then((found) => !stale && setHits(found))
        .catch(() => !stale && setHits([]));
    }, 200);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [text, jobId]);

  return (
    <div className="flex flex-col gap-2">
      <SearchInput label="Search Standards" placeholder={placeholder} value={text} autoFocus={autoFocus} onChange={(event) => setText(event.target.value)} />
      {hits && (
        <div className="overflow-hidden rounded-lg bg-muted/40">
          {hits.length === 0 ? (
            <p className="px-3 py-3 text-sm text-muted-foreground">Nothing matches. Clauses show here once they're added to a book.</p>
          ) : (
            <ul className={rowLines}>
              {hits.map((hit) => {
                const taken = exclude.includes(hit.clauseId);
                const inner = (
                  <>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="font-semibold break-words">
                        {hit.label}
                        {hit.heading && <span className="font-normal"> {hit.heading}</span>}
                      </span>
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                        {hit.name}
                        {hit.page ? ` · page ${hit.page}` : ""}
                        {hit.jobEdition && <Badge variant="outline">This job</Badge>}
                        {hit.superseded && <Badge variant="outline">Superseded</Badge>}
                      </span>
                    </span>
                  </>
                );
                const rowClass = cn("flex min-h-touch w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-hover", taken && "opacity-50");
                return (
                  <li key={hit.clauseId}>
                    {onPick ? (
                      <button type="button" disabled={taken} className={rowClass} onClick={() => onPick(hit)}>
                        {inner}
                      </button>
                    ) : (
                      <a href={`/standards/clause/${hit.clauseId}`} className={rowClass}>
                        {inner}
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

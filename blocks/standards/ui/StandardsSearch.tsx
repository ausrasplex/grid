"use client";

// /standards' search (docs/standards-block.md "Search"): one box, three
// groups: Clauses (numbers and headings), Notes, and Inside PDFs (words in
// unlocked PDFs, opening at the page with the words marked).
import { useEffect, useState } from "react";
import { Badge, SearchInput, Section, api, rowLines } from "@grid/ui";
import type { NoteHit, PageHit } from "../search";
import type { ClauseHit } from "./ClauseSearch";

interface Found {
  clauses: ClauseHit[];
  notes: NoteHit[];
  pages: PageHit[];
}

/** A snippet with the matching words between « and », shown with <mark>s. */
function Snippet({ text }: { text: string }) {
  return (
    <span className="text-sm">
      {text.split(/(«[^»]*»)/g).map((part, index) =>
        part.startsWith("«") && part.endsWith("»") ? (
          <mark key={index} className="rounded-sm bg-primary/30 px-0.5 text-foreground">
            {part.slice(1, -1)}
          </mark>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </span>
  );
}

const rowClass = "flex min-h-touch w-full items-center gap-3 px-4 py-2.5 transition-colors hover:bg-hover sm:px-5";

export function StandardsSearch({ solo, onSearching }: { solo: boolean; onSearching?: (searching: boolean) => void }) {
  const [text, setText] = useState("");
  const [found, setFound] = useState<Found | null>(null);

  useEffect(() => {
    const words = text.trim();
    onSearching?.(!!words);
    if (!words) return setFound(null);
    let stale = false;
    const timer = setTimeout(() => {
      api<Found>(`/standards/search/all?${new URLSearchParams({ text: words })}`)
        .then((result) => !stale && setFound(result))
        .catch(() => !stale && setFound({ clauses: [], notes: [], pages: [] }));
    }, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
    // onSearching is the parent's setter: stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const nothing = found && !found.clauses.length && !found.notes.length && !found.pages.length;

  return (
    <div className="flex flex-col gap-4">
      <SearchInput label="Search Standards" placeholder="Search clauses, Notes and PDFs, e.g. 3.7.2 or RCD" value={text} onChange={(event) => setText(event.target.value)} />
      {nothing && <p className="px-1 text-sm text-muted-foreground">Nothing matches. Clause numbers and headings, your Notes and the words in unlocked PDFs are searched.</p>}

      {found && found.clauses.length > 0 && (
        <Section title={`Clauses · ${found.clauses.length}`} flush>
          <ul className={rowLines}>
            {found.clauses.map((hit) => (
              <li key={hit.clauseId}>
                <a href={`/standards/clause/${hit.clauseId}`} className={rowClass}>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="break-words">
                      <span className="font-semibold">{hit.label}</span> {hit.heading}
                    </span>
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                      {hit.name}
                      {hit.page ? ` · page ${hit.page}` : ""}
                      {hit.superseded && <Badge variant="outline">Superseded</Badge>}
                    </span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {found && found.notes.length > 0 && (
        <Section title={`Notes · ${found.notes.length}`} flush>
          <ul className={rowLines}>
            {found.notes.map((note) => (
              <li key={note.id}>
                <a href={`/standards/note/${note.id}`} className={rowClass}>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="font-semibold break-words">{note.title}</span>
                    {note.clauses.length > 0 && <span className="text-sm text-muted-foreground">{note.clauses.join(" · ")}</span>}
                    {note.snippet && <Snippet text={note.snippet} />}
                  </span>
                  {!solo && <Badge variant="outline">{note.scope === "mine" ? "Mine" : "Team"}</Badge>}
                </a>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {found && found.pages.length > 0 && (
        <Section title={`Inside PDFs · ${found.pages.length}`} description="Words in your unlocked PDFs. Tap one to open it at that page." flush>
          <ul className={rowLines}>
            {found.pages.map((hit) => (
              <li key={`${hit.bookId}:${hit.page}`}>
                <a href={`/standards/book/${hit.bookId}/pdf/${hit.page}/${encodeURIComponent(text.trim())}`} className={rowClass}>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="break-words">
                      {hit.clause ? (
                        <>
                          <span className="font-semibold">{hit.clause.label}</span> {hit.clause.heading}
                        </>
                      ) : (
                        <span className="font-semibold">{hit.contents ? "Contents" : `Page ${hit.page}`}</span>
                      )}
                    </span>
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                      {hit.bookName}
                      {hit.bookTitle ? ` ${hit.bookTitle}` : ""} · PDF page {hit.page}
                      {hit.superseded && <Badge variant="outline">Superseded</Badge>}
                    </span>
                    <Snippet text={hit.snippet} />
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

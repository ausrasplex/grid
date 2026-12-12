"use client";

// One clause (docs/standards-block.md "Pages"): its book and page in the
// copy, the Notes linked to it, where it's used ("Used on": active things on
// jobs you can see), and the same number in other editions.
import { useState } from "react";
import { ArrowLeft, FileText, Plus } from "lucide-react";
import { Alert, Badge, Button, PageHeader, Section, Stack, api, buttonVariants, rowLines, useAction } from "@grid/ui";
import type { StandardUse } from "@grid/core";
import type { BookJson, ClauseJson } from "../service";
import { NewNoteSheet, type NoteListJson } from "./StandardsHome";

export function ClausePage({
  clause,
  book,
  notes,
  usedOn,
  otherEditions,
  myNotes,
  canWriteForBusiness,
  solo,
}: {
  clause: ClauseJson;
  book: BookJson;
  notes: { id: string; title: string; scope: "mine" | "business" }[];
  usedOn: { group: string; uses: StandardUse[] }[];
  otherEditions: { bookId: string; bookName: string; current: boolean; clauseId: string | null; heading: string | null }[];
  /** Notes you can add this clause to. */
  myNotes: NoteListJson[];
  canWriteForBusiness: boolean;
  solo: boolean;
}) {
  const [newNote, setNewNote] = useState(false);
  const [picking, setPicking] = useState(false);
  const action = useAction();
  const linked = new Set(notes.map((note) => note.id));
  const addable = myNotes.filter((note) => !linked.has(note.id));

  return (
    <>
      <PageHeader
        title={`${clause.label} ${clause.heading}`.trim()}
        meta={
          <a href={`/standards/book/${book.id}`} className="inline-flex items-center gap-1 hover:underline">
            <ArrowLeft className="size-3.5" /> {book.name}
            {book.title ? ` ${book.title}` : ""}
          </a>
        }
      />
      <Stack>
        <Section
          title="In your copy"
          actions={
            book.pdfStatus === "READY" && clause.pdfPage ? (
              <a href={`/standards/book/${book.id}/pdf/${clause.pdfPage}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                <FileText className="size-4" /> Open in the PDF
              </a>
            ) : undefined
          }
        >
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-muted-foreground">Page</dt>
              <dd className="font-medium">{clause.page ?? "Not noted"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Edition</dt>
              <dd className="flex items-center gap-2 font-medium">
                {book.name} {book.current ? <Badge variant="outline">Current</Badge> : <Badge variant="outline">Superseded</Badge>}
              </dd>
            </div>
            {book.whereMyCopyIs && (
              <div>
                <dt className="text-muted-foreground">Where the copy is</dt>
                <dd className="font-medium">{book.whereMyCopyIs}</dd>
              </div>
            )}
            {clause.changedIn && (
              <div>
                <dt className="text-muted-foreground">Changed in</dt>
                <dd className="font-medium">{clause.changedIn}</dd>
              </div>
            )}
          </dl>
        </Section>

        <Section title="Notes" description="Your own words about this clause. One Note can link to the same clause in each edition." flush>
          {notes.length > 0 && (
            <ul className={rowLines}>
              {notes.map((note) => (
                <li key={note.id}>
                  <a href={`/standards/note/${note.id}`} className="flex min-h-touch items-center gap-3 px-4 py-2.5 transition-colors hover:bg-hover sm:px-5">
                    <span className="min-w-0 flex-1 font-semibold break-words">{note.title}</span>
                    {!solo && <Badge variant="outline">{note.scope === "mine" ? "Mine" : "Team"}</Badge>}
                  </a>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-col gap-3 px-4 py-4 sm:px-5">
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setNewNote(true)}>
                <Plus className="size-4" /> New Note
              </Button>
              {addable.length > 0 && (
                <Button variant="outline" onClick={() => setPicking(!picking)}>
                  <Plus className="size-4" /> Add to a Note
                </Button>
              )}
            </div>
            {picking && (
              <ul className="flex flex-col overflow-hidden rounded-lg bg-muted/40">
                {addable.map((note) => (
                  <li key={note.id}>
                    <button
                      type="button"
                      disabled={action.busy}
                      className="flex min-h-touch w-full items-center gap-3 px-3 py-2 text-left hover:bg-hover"
                      onClick={() =>
                        void action.run(async () => {
                          await api(`/standards/notes/${note.id}/links`, { body: { clauseId: clause.id } });
                          window.location.reload();
                        })
                      }
                    >
                      <span className="min-w-0 flex-1 break-words">{note.title}</span>
                      {!solo && <Badge variant="outline">{note.scope === "mine" ? "Mine" : "Team"}</Badge>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <Alert variant="error">{action.error}</Alert>
          </div>
        </Section>

        <Section title="Used on" description="Open quotes, unpaid invoices, saved Kits, unticked checklist items and reports on active jobs that point to this clause." flush>
          {usedOn.length === 0 ? (
            <p className="px-4 py-4 text-sm text-muted-foreground sm:px-5">Nothing active uses this clause. Add it from a quote, Kit, invoice or checklist line with Add a Standard.</p>
          ) : (
            usedOn.map((entry) => (
              <div key={entry.group}>
                <h3 className="px-4 pt-3 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase sm:px-5">
                  {entry.group} · {entry.uses.length}
                </h3>
                <ul className={rowLines}>
                  {entry.uses.map((use) => (
                    <li key={use.href + use.meta}>
                      <a href={use.href} className="flex min-h-touch items-center gap-3 px-4 py-2.5 transition-colors hover:bg-hover sm:px-5">
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="font-semibold break-words">{use.title}</span>
                          {use.meta && <span className="text-sm break-words text-muted-foreground">{use.meta}</span>}
                        </span>
                        {use.badge && <Badge variant="outline">{use.badge}</Badge>}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </Section>

        {otherEditions.length > 0 && (
          <Section title="Other editions" description="The same number in your other editions of this Standard. Numbers often move between editions, so check it's the same thing." flush>
            <ul className={rowLines}>
              {otherEditions.map((edition) => (
                <li key={edition.bookId}>
                  <a href={edition.clauseId ? `/standards/clause/${edition.clauseId}` : `/standards/book/${edition.bookId}`} className="flex min-h-touch items-center gap-3 px-4 py-2.5 transition-colors hover:bg-hover sm:px-5">
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="font-semibold">{edition.bookName}</span>
                      <span className="text-sm text-muted-foreground">{edition.clauseId ? `${clause.label} ${edition.heading ?? ""}`.trim() : `No ${clause.label} in its index yet`}</span>
                    </span>
                    <Badge variant="outline">{edition.current ? "Current" : "Superseded"}</Badge>
                  </a>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </Stack>
      {newNote && <NewNoteSheet canWriteForBusiness={canWriteForBusiness && !solo} linkClauseId={clause.id} onClose={() => setNewNote(false)} />}
    </>
  );
}

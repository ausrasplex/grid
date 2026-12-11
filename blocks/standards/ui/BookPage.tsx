"use client";

// One book (docs/standards-block.md "Pages"): its details, sharing (my own
// books), which edition is Current, and the clause index as a tree. Adding
// clauses is quick: type "3.7.2 Protection against overload", press Enter,
// and the box is ready for the next one.
import { useMemo, useState } from "react";
import { ArrowLeft, Pencil, Plus, Trash2 } from "lucide-react";
import { ActionButton, Alert, Badge, Button, EmptyState, Field, PageHeader, Section, SelectField, Sheet, SheetContent, Stack, Switch, SwitchText, api, cn, rowLines, useAction } from "@grid/ui";
import { amendmentText, parentNumber, type ClauseKind } from "../clause-text";
import type { PdfStateJson } from "../pdfs";
import type { BookJson, ClauseJson } from "../service";
import { BookForm } from "./BookForm";
import { PdfCard } from "./BookPdf";

const KINDS: { value: ClauseKind; label: string }[] = [
  { value: "CLAUSE", label: "Clause" },
  { value: "TABLE", label: "Table" },
  { value: "FIGURE", label: "Figure" },
  { value: "APPENDIX", label: "Appendix" },
];

export function BookPage({
  book,
  initialClauses,
  editions,
  supersedes,
  books,
  pdf,
  canAddForBusiness,
  solo,
}: {
  book: BookJson;
  /** Its unlocked PDF, if any (Part 2). */
  pdf: PdfStateJson;
  initialClauses: ClauseJson[];
  /** Other editions of the same Standard you can see. */
  editions: BookJson[];
  /** Older editions this one replaces. */
  supersedes: BookJson[];
  books: BookJson[];
  canAddForBusiness: boolean;
  solo: boolean;
}) {
  const [clauses, setClauses] = useState(initialClauses);
  const [editing, setEditing] = useState(false);
  const [clauseSheet, setClauseSheet] = useState<ClauseJson | null>(null);
  const [typed, setTyped] = useState("");
  const [page, setPage] = useState("");
  const [shared, setShared] = useState(book.sharedHere);
  const add = useAction();
  const change = useAction();

  // Depth in the tree from the numbering: 3 → 3.7 → 3.7.2, only where the parent is in the index too.
  const depthOf = useMemo(() => {
    const numbers = new Set(clauses.filter((clause) => clause.kind === "CLAUSE").map((clause) => clause.number));
    return (clause: ClauseJson) => {
      if (clause.kind !== "CLAUSE") return 0;
      let depth = 0;
      for (let parent = parentNumber(clause.number); parent; parent = parentNumber(parent)) if (numbers.has(parent)) depth += 1;
      return Math.min(depth, 3);
    };
  }, [clauses]);

  const addClause = () =>
    add.run(async () => {
      const saved = await api<ClauseJson>(`/standards/books/${book.id}/clauses`, { body: { typed, page: page || null } });
      setClauses((list) => [...list, saved].sort((first, second) => sortValue(first).localeCompare(sortValue(second))));
      setTyped("");
      setPage("");
    });

  return (
    <>
      <PageHeader
        title={book.name}
        meta={
          <a href="/standards" className="inline-flex items-center gap-1 hover:underline">
            <ArrowLeft className="size-3.5" /> Standards
          </a>
        }
        subtitle={book.title || undefined}
        actions={book.canEdit ? <ActionButton icon={<Pencil />} variant="outline" label="Change" onClick={() => setEditing(true)} /> : undefined}
      />
      <Stack>
        <Section title="Details">
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">Edition</dt>
              <dd className="flex flex-wrap items-center gap-2 font-medium">
                {book.version || "Not given"}
                {book.current ? <Badge variant="outline">Current</Badge> : <Badge variant="outline">Superseded</Badge>}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Whose</dt>
              <dd className="font-medium">{book.owner === "mine" ? "Mine" : book.owner === "shared" ? `${book.ownerName ?? "Someone"}'s, shared with the team` : "The business's"}</dd>
            </div>
            {book.amendments.length > 0 && (
              <div className="sm:col-span-2">
                <dt className="text-muted-foreground">Amendments</dt>
                <dd className="font-medium">{book.amendments.map((amendment) => `${amendmentText(amendment)}${amendment.note ? ` – ${amendment.note}` : ""}`).join(" · ")}</dd>
              </div>
            )}
            {book.whereMyCopyIs && (
              <div className="sm:col-span-2">
                <dt className="text-muted-foreground">Where the copy is</dt>
                <dd className="font-medium">{book.whereMyCopyIs}</dd>
              </div>
            )}
          </dl>
        </Section>

        {book.owner === "mine" && !solo && (
          <Section title="Sharing">
            <label className="flex items-center justify-between gap-4">
              <SwitchText title="Share with the business" description="The team can see and search this book and its clauses, but only you can change it. Leaving the business, or switching this off, takes it away again. Notes and reports keep what they copied." />
              <Switch
                checked={shared}
                disabled={change.busy}
                onCheckedChange={(checked) =>
                  void change.run(async () => {
                    const saved = await api<{ shared: boolean }>(`/standards/books/${book.id}/share`, { method: "PUT", body: { shared: checked } });
                    setShared(saved.shared);
                  })
                }
              />
            </label>
          </Section>
        )}

        {(editions.length > 0 || !book.current) && (
          <Section title="Editions" description="Which edition is Current is up to you: a newer year isn't always the one in force.">
            <div className="flex flex-col gap-3">
              {book.canEdit ? (
                <SelectField
                  label="This edition is"
                  value={book.supersededBy?.id ?? ""}
                  disabled={change.busy}
                  onChange={(event) =>
                    void change.run(async () => {
                      await api(`/standards/books/${book.id}/superseded`, { method: "PUT", body: { supersededById: event.target.value || null } });
                      window.location.reload();
                    })
                  }
                  options={[{ value: "", label: "Current" }, ...editions.map((entry) => ({ value: entry.id, label: `Superseded by ${entry.name}` }))]}
                />
              ) : (
                <p className="text-sm">{book.current ? "Current." : `Superseded by ${book.supersededBy?.name}.`}</p>
              )}
              {editions.length > 0 && (
                <ul className="flex flex-col gap-1 text-sm">
                  {editions.map((entry) => (
                    <li key={entry.id}>
                      <a href={`/standards/book/${entry.id}`} className="font-medium hover:underline">
                        {entry.name}
                      </a>
                      <span className="text-muted-foreground">
                        {" "}
                        {entry.current ? "Current" : "Superseded"}
                        {supersedes.some((older) => older.id === entry.id) ? " · replaced by this one" : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Section>
        )}

        <PdfCard book={book} initial={pdf} />

        <Section title={`Clauses · ${clauses.length}`} description={pdf.status === "READY" ? "Found in the PDF or typed in. Tap one to open it in the PDF." : "The numbers and headings, never the words. Add them as you use them."} flush>
          {book.canEdit && (
            <form
              className="flex flex-col gap-3 px-4 pb-4 sm:flex-row sm:items-end sm:px-5"
              onSubmit={(event) => {
                event.preventDefault();
                if (typed.trim()) void addClause();
              }}
            >
              <div className="min-w-0 flex-1">
                <Field label="Add a clause" placeholder="e.g. 3.7.2 Protection against overload · Table 3.1 …" value={typed} onChange={(event) => setTyped(event.target.value)} enterKeyHint="done" />
              </div>
              <div className="sm:w-28">
                <Field label="Page" placeholder="Optional" inputMode="numeric" value={page} onChange={(event) => setPage(event.target.value)} />
              </div>
              <Button type="submit" className="h-touch" disabled={!typed.trim() || add.busy}>
                <Plus className="size-4" /> Add
              </Button>
            </form>
          )}
          {add.error && (
            <div className="px-4 pb-3 sm:px-5">
              <Alert variant="error">{add.error}</Alert>
            </div>
          )}
          {clauses.length === 0 ? (
            <EmptyState title="No clauses yet" padded>
              {book.canEdit ? "Type the number then the heading, as it reads in the book." : "Its owner hasn't added any yet."}
            </EmptyState>
          ) : (
            <ul className={rowLines}>
              {clauses.map((clause) => (
                <li key={clause.id}>
                  <button type="button" onClick={() => setClauseSheet(clause)} className="flex min-h-touch w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-hover sm:px-5">
                    <span className={cn("flex min-w-0 flex-1 flex-col gap-0.5", ["", "pl-4", "pl-8", "pl-12"][depthOf(clause)])}>
                      <span className="break-words">
                        <span className="font-semibold">{clause.label}</span> {clause.heading}
                      </span>
                      {(clause.page || clause.pdfPage || clause.changedIn || clause.noteCount > 0) && (
                        <span className="text-sm text-muted-foreground">
                          {[clause.page ? `Page ${clause.page}` : null, clause.pdfPage ? `PDF page ${clause.pdfPage}` : null, clause.changedIn ? `Changed in ${clause.changedIn}` : null, clause.noteCount ? `${clause.noteCount} Note${clause.noteCount === 1 ? "" : "s"}` : null].filter(Boolean).join(" · ")}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Section>

        {book.canEdit && <DeleteBook book={book} />}
      </Stack>

      {editing && <BookForm book={book} books={books} canAddForBusiness={canAddForBusiness} onClose={() => setEditing(false)} />}
      {clauseSheet && (
        <ClauseSheet
          clause={clauseSheet}
          bookId={book.id}
          hasPdf={pdf.status === "READY"}
          canEdit={book.canEdit}
          onClose={() => setClauseSheet(null)}
          onSaved={(saved) => {
            setClauses((list) => list.map((entry) => (entry.id === saved.id ? saved : entry)).sort((first, second) => sortValue(first).localeCompare(sortValue(second))));
            setClauseSheet(null);
          }}
          onDeleted={(id) => {
            setClauses((list) => list.filter((entry) => entry.id !== id));
            setClauseSheet(null);
          }}
        />
      )}
    </>
  );
}

/** Same order as the server's sortKey, near enough for a list just changed on screen. */
const sortValue = (clause: ClauseJson) =>
  `${KINDS.findIndex((kind) => kind.value === clause.kind)}|${clause.number
    .split(".")
    .map((part) => (/^\d+/.test(part) ? part.padStart(6, "0") : `~${part}`))
    .join(".")}`;

function ClauseSheet({
  clause,
  bookId,
  hasPdf,
  canEdit,
  onClose,
  onSaved,
  onDeleted,
}: {
  clause: ClauseJson;
  bookId: string;
  hasPdf: boolean;
  canEdit: boolean; onClose: () => void; onSaved: (clause: ClauseJson) => void; onDeleted: (id: string) => void }) {
  const [kind, setKind] = useState<ClauseKind>(clause.kind);
  const [number, setNumber] = useState(clause.number);
  const [heading, setHeading] = useState(clause.heading);
  const [page, setPage] = useState(clause.page ?? "");
  const [changedIn, setChangedIn] = useState(clause.changedIn ?? "");
  const [pdfPage, setPdfPage] = useState(clause.pdfPage ? String(clause.pdfPage) : "");
  const action = useAction();
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        title={`${clause.label} ${clause.heading}`.trim()}
        footer={
          canEdit ? (
            <Button
              size="lg"
              className="w-full"
              disabled={!number.trim() || action.busy}
              onClick={() => void action.run(async () => onSaved(await api<ClauseJson>(`/standards/clauses/${clause.id}`, { method: "PUT", body: { kind, number, heading, page: page || null, changedIn: changedIn || null, ...(hasPdf ? { pdfPage: Number(pdfPage) > 0 ? Math.round(Number(pdfPage)) : null } : {}) } })))}
            >
              Save
            </Button>
          ) : undefined
        }
      >
        <div className="flex flex-col gap-4 px-2">
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            <a href={`/standards/clause/${clause.id}`} className="text-sm font-medium text-primary hover:underline">
              Open the clause: its Notes and other editions
            </a>
            {hasPdf && clause.pdfPage && (
              <a href={`/standards/book/${bookId}/pdf/${clause.pdfPage}`} className="text-sm font-medium text-primary hover:underline">
                Open in the PDF
              </a>
            )}
          </div>
          {canEdit ? (
            <>
              <div className="grid grid-cols-[8rem_1fr] gap-3">
                <SelectField label="Kind" value={kind} onChange={(event) => setKind(event.target.value as ClauseKind)} options={KINDS} />
                <Field label="Number" value={number} onChange={(event) => setNumber(event.target.value)} />
              </div>
              <Field label="Heading" value={heading} onChange={(event) => setHeading(event.target.value)} />
              <div className="grid grid-cols-2 gap-3">
                <Field label="Page in the copy" placeholder="Optional" value={page} onChange={(event) => setPage(event.target.value)} />
                <Field label="Changed in" placeholder="e.g. Amdt 2" value={changedIn} onChange={(event) => setChangedIn(event.target.value)} />
              </div>
              {hasPdf && <Field label="Page in the PDF in Grid" placeholder="Optional" inputMode="numeric" value={pdfPage} onChange={(event) => setPdfPage(event.target.value)} hint="Where it opens. Grid fills this in for clauses it found in the PDF." />}
              <div>
                <Button
                  type="button"
                  variant="ghost"
                  className="text-destructive"
                  disabled={action.busy}
                  onClick={() => {
                    if (!window.confirm(`Remove ${clause.label} from this book? Notes linked to it keep what they copied.`)) return;
                    void action.run(async () => {
                      await api(`/standards/clauses/${clause.id}`, { method: "DELETE" });
                      onDeleted(clause.id);
                    });
                  }}
                >
                  <Trash2 className="size-4" /> Remove this clause
                </Button>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">{[clause.page ? `Page ${clause.page}` : null, clause.pdfPage ? `PDF page ${clause.pdfPage}` : null, clause.changedIn ? `Changed in ${clause.changedIn}` : null].filter(Boolean).join(" · ") || "Only the book's owner can change it."}</p>
          )}
          <Alert variant="error">{action.error}</Alert>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function DeleteBook({ book }: { book: BookJson }) {
  const [sure, setSure] = useState(false);
  const action = useAction();
  return (
    <Section title="Remove book" description="Its clause index goes too. Notes, jobs and reports keep what they copied from it.">
      {sure ? (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setSure(false)}>
            Keep it
          </Button>
          <Button
            variant="destructive"
            disabled={action.busy}
            onClick={() =>
              void action.run(async () => {
                await api(`/standards/books/${book.id}`, { method: "DELETE" });
                window.location.href = "/standards";
              })
            }
          >
            Yes, remove {book.name}
          </Button>
        </div>
      ) : (
        <div>
          <Button variant="outline" className="text-destructive" onClick={() => setSure(true)}>
            <Trash2 className="size-4" /> Remove book
          </Button>
        </div>
      )}
      <Alert variant="error">{action.error}</Alert>
    </Section>
  );
}

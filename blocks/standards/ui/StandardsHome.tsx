"use client";

// /standards (docs/standards-block.md "Pages"): search at the top, then
// Books (mine, shared with the team, the business's) or Notes. Superseded
// editions are tucked away until asked for.
import { useState } from "react";
import { Plus } from "lucide-react";
import { ActionButton, Alert, Badge, Button, EmptyState, Field, PageHeader, Section, Segmented, Sheet, SheetContent, Stack, api, rowLines, useAction } from "@grid/ui";
import type { BookJson } from "../service";
import { BookForm } from "./BookForm";
import { StandardsSearch } from "./StandardsSearch";

export interface NoteListJson {
  id: string;
  scope: "mine" | "business";
  title: string;
  body: string;
  updatedAt: string;
  clauses: string[];
}

export function StandardsHome({
  books,
  notes,
  canAddForBusiness,
  canWriteForBusiness,
  solo,
  startTab = "books",
}: {
  books: BookJson[];
  notes: NoteListJson[];
  canAddForBusiness: boolean;
  canWriteForBusiness: boolean;
  solo: boolean;
  startTab?: "books" | "notes";
}) {
  const [tab, setTab] = useState<"books" | "notes">(startTab);
  const [adding, setAdding] = useState(false);
  const [newNote, setNewNote] = useState(false);
  const [showSuperseded, setShowSuperseded] = useState(false);
  // While searching, the results take the page: the lists come back when the box is cleared.
  const [searching, setSearching] = useState(false);

  const supersededCount = books.filter((book) => !book.current).length;
  const shown = books.filter((book) => showSuperseded || book.current);
  const groups: { title: string; description?: string; books: BookJson[] }[] = [
    { title: "My books", description: "Yours, like your Wallet. They go with you.", books: shown.filter((book) => book.owner === "mine") },
    { title: "Shared with the team", description: "Other people's own books, shared with this business.", books: shown.filter((book) => book.owner === "shared") },
    { title: "The business's books", description: solo ? undefined : "The whole team sees these.", books: shown.filter((book) => book.owner === "business") },
  ];

  return (
    <>
      <PageHeader
        title="Standards"
        meta={`${books.length} book${books.length === 1 ? "" : "s"} · ${notes.length} Note${notes.length === 1 ? "" : "s"}`}
        actions={
          tab === "books" ? <ActionButton icon={<Plus />} label="Add book" onClick={() => setAdding(true)} /> : <ActionButton icon={<Plus />} label="New Note" onClick={() => setNewNote(true)} />
        }
      />
      <Stack>
        <StandardsSearch solo={solo} onSearching={setSearching} />
        {!searching && (
          <Segmented
            label="Show"
            value={tab}
            onChange={setTab}
            items={[
              { value: "books", label: "Books", count: books.length },
              { value: "notes", label: "Notes", count: notes.length },
            ]}
          />
        )}

        {!searching &&
          tab === "books" &&
          (books.length === 0 ? (
            <EmptyState
              title="No Standards books yet"
              action={
                <Button onClick={() => setAdding(true)}>
                  <Plus className="size-4" /> Add book
                </Button>
              }
            >
              Add each edition you own, like AS/NZS 3000:2018 Wiring Rules, then add clauses as you use them. Bought Standards are locked PDFs, so Grid keeps the numbers and headings and you read the
              words in your own copy.
            </EmptyState>
          ) : (
            <>
              {groups
                .filter((group) => group.books.length)
                .map((group) => (
                  <Section key={group.title} title={group.title} description={group.description} flush>
                    <ul className={rowLines}>
                      {group.books.map((book) => (
                        <li key={book.id}>
                          <a href={`/standards/book/${book.id}`} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-hover sm:px-5">
                            <span className="flex min-w-0 flex-1 flex-col gap-1">
                              <span className="font-semibold break-words">
                                {book.name}
                                {book.title && <span className="font-normal"> {book.title}</span>}
                              </span>
                              <span className="text-sm text-muted-foreground">
                                {[
                                  `${book.clauseCount} clause${book.clauseCount === 1 ? "" : "s"}`,
                                  book.amendments.length ? `Amdt ${book.amendments.map((amendment) => amendment.number).join(", ")}` : null,
                                  book.ownerName,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </span>
                            </span>
                            {book.owner === "mine" && book.sharedHere && !solo && <Badge variant="outline">Shared</Badge>}
                            {!book.current && <Badge variant="outline">Superseded</Badge>}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </Section>
                ))}
              {supersededCount > 0 && (
                <div>
                  <Button variant="ghost" size="sm" onClick={() => setShowSuperseded(!showSuperseded)}>
                    {showSuperseded ? "Hide superseded editions" : `Show superseded editions (${supersededCount})`}
                  </Button>
                </div>
              )}
            </>
          ))}

        {!searching &&
          tab === "notes" &&
          (notes.length === 0 ? (
            <EmptyState
              title="No Notes yet"
              action={
                <Button onClick={() => setNewNote(true)}>
                  <Plus className="size-4" /> New Note
                </Button>
              }
            >
              A Note is your own words about something, like "RCD protection on final subcircuits", linked to the clauses it's about. When a new edition comes out, link the same Note to it too.
            </EmptyState>
          ) : (
            <Section flush>
              <ul className={rowLines}>
                {notes.map((note) => (
                  <li key={note.id}>
                    <a href={`/standards/note/${note.id}`} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-hover sm:px-5">
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="font-semibold break-words">{note.title}</span>
                        {note.clauses.length > 0 && <span className="text-sm text-muted-foreground">{note.clauses.join(" · ")}</span>}
                        {note.body && <span className="line-clamp-2 text-sm">{note.body}</span>}
                      </span>
                      {!solo && <Badge variant="outline">{note.scope === "mine" ? "Mine" : "Team"}</Badge>}
                    </a>
                  </li>
                ))}
              </ul>
            </Section>
          ))}
      </Stack>

      {adding && <BookForm book={null} books={books} canAddForBusiness={canAddForBusiness} onClose={() => setAdding(false)} />}
      {newNote && <NewNoteSheet canWriteForBusiness={canWriteForBusiness && !solo} onClose={() => setNewNote(false)} />}
    </>
  );
}

/** New Note: a title, your words, and mine or the team's. Clauses are linked on its page. */
export function NewNoteSheet({ canWriteForBusiness, onClose, linkClauseId }: { canWriteForBusiness: boolean; onClose: () => void; linkClauseId?: string }) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [scope, setScope] = useState<"mine" | "business">("mine");
  const action = useAction();
  const save = () =>
    action.run(async () => {
      const saved = await api<{ id: string }>("/standards/notes", { body: { title, body, scope } });
      if (linkClauseId) await api(`/standards/notes/${saved.id}/links`, { body: { clauseId: linkClauseId } });
      window.location.href = `/standards/note/${saved.id}`;
    });
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        title="New Note"
        footer={
          <Button size="lg" className="w-full" disabled={!title.trim() || action.busy} onClick={() => void save()}>
            Save Note
          </Button>
        }
      >
        <form
          className="flex flex-col gap-4 px-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (title.trim()) void save();
          }}
        >
          {canWriteForBusiness && (
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">Who sees it</span>
              <Segmented
                label="Who sees it"
                value={scope}
                onChange={setScope}
                items={[
                  { value: "mine", label: "Only me" },
                  { value: "business", label: "The team" },
                ]}
              />
            </div>
          )}
          <Field label="Title" placeholder="e.g. RCD protection on final subcircuits" value={title} autoFocus onChange={(event) => setTitle(event.target.value)} />
          <div className="flex flex-col gap-2 lg:max-w-2xl">
            <label htmlFor="note-body" className="text-sm font-medium">
              Note
            </label>
            <textarea
              id="note-body"
              rows={6}
              value={body}
              placeholder="Your own words: what to check, what inspectors look for…"
              onChange={(event) => setBody(event.target.value)}
              className="rounded-lg border border-input bg-card px-3 py-2 text-base"
            />
          </div>
          <Alert variant="error">{action.error}</Alert>
        </form>
      </SheetContent>
    </Sheet>
  );
}

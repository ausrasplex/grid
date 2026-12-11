"use client";

// A Standards Note (docs/standards-block.md "Notes"): your words, and the
// clauses it's about in any book or edition. Each link keeps a copy of the
// clause and book, so it reads the same when the book is no longer shared
// or is gone. "Link the new edition" offers the same number in the newer book.
import { useState } from "react";
import { ArrowLeft, Link2, Pencil, Trash2, X } from "lucide-react";
import { ActionButton, Alert, Button, Field, PageHeader, Section, Stack, api, rowLines, useAction } from "@grid/ui";
import type { NoteJson } from "../service";
import { ClauseSearch } from "./ClauseSearch";

export function NotePage({ initial, solo }: { initial: NoteJson; solo: boolean }) {
  const [note, setNote] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(note.title);
  const [body, setBody] = useState(note.body);
  const [sure, setSure] = useState(false);
  const save = useAction();
  const links = useAction();

  const link = (clauseId: string) => links.run(async () => setNote(await api<NoteJson>(`/standards/notes/${note.id}/links`, { body: { clauseId } })));

  return (
    <>
      <PageHeader
        title={note.title}
        meta={
          <a href="/standards/notes" className="inline-flex items-center gap-1 hover:underline">
            <ArrowLeft className="size-3.5" /> Notes
          </a>
        }
        actions={note.canEdit && !editing ? <ActionButton icon={<Pencil />} variant="outline" label="Change" onClick={() => setEditing(true)} /> : undefined}
      />
      <Stack>
        <Section title={solo ? "Note" : note.scope === "mine" ? "Note · only you see it" : "Note · the team sees it"} description={note.scope === "business" ? `Started by ${note.createdByName}` : undefined}>
          {editing ? (
            <form
              className="flex flex-col gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                void save.run(async () => {
                  await api(`/standards/notes/${note.id}`, { method: "PUT", body: { title, body, scope: note.scope } });
                  setNote({ ...note, title: title.trim(), body: body.trim() });
                  setEditing(false);
                });
              }}
            >
              <Field label="Title" value={title} onChange={(event) => setTitle(event.target.value)} />
              <div className="flex flex-col gap-2 lg:max-w-2xl">
                <label htmlFor="note-body" className="text-sm font-medium">
                  Note
                </label>
                <textarea id="note-body" rows={8} value={body} onChange={(event) => setBody(event.target.value)} className="rounded-lg border border-input bg-card px-3 py-2 text-base" />
              </div>
              <div className="flex gap-2">
                <Button type="submit" disabled={!title.trim() || save.busy}>
                  Save
                </Button>
                <Button type="button" variant="outline" onClick={() => (setEditing(false), setTitle(note.title), setBody(note.body))}>
                  Cancel
                </Button>
              </div>
              <Alert variant="error">{save.error}</Alert>
            </form>
          ) : note.body ? (
            <p className="whitespace-pre-wrap">{note.body}</p>
          ) : (
            <p className="text-sm text-muted-foreground">No words yet.</p>
          )}
        </Section>

        <Section title={`Clauses · ${note.links.length}`} description="What this Note is about, in each book and edition. Each one keeps the details it was linked with." flush>
          {note.links.length > 0 && (
            <ul className={rowLines}>
              {note.links.map((entry) => (
                <li key={entry.id} className="flex flex-col gap-2 px-4 py-3 sm:px-5">
                  <div className="flex items-start gap-3">
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      {entry.canOpen ? (
                        <a href={`/standards/clause/${entry.clauseId}`} className="font-semibold break-words hover:underline">
                          {entry.label} {entry.heading}
                        </a>
                      ) : (
                        <span className="font-semibold break-words">
                          {entry.label} {entry.heading}
                        </span>
                      )}
                      <span className="text-sm text-muted-foreground">
                        {entry.name}
                        {entry.bookTitle ? ` ${entry.bookTitle}` : ""}
                      </span>
                      {!entry.canOpen && <span className="text-xs text-muted-foreground">Book not in Grid for you</span>}
                    </div>
                    {note.canEdit && (
                      <Button variant="ghost" size="icon" aria-label={`Take ${entry.label} off this Note`} disabled={links.busy} onClick={() => void links.run(async () => setNote(await api<NoteJson>(`/standards/notes/${note.id}/links/${entry.id}`, { method: "DELETE" })))}>
                        <X className="size-4" />
                      </Button>
                    )}
                  </div>
                  {note.canEdit && entry.newEdition && (
                    <div className="flex flex-col gap-2 rounded-lg bg-muted/50 px-3 py-2.5 text-sm sm:flex-row sm:items-center">
                      {entry.newEdition.clauseId ? (
                        <>
                          <span className="min-w-0 flex-1">
                            <span className="font-semibold">New edition:</span> {entry.newEdition.bookName} has {entry.newEdition.label} too. Check it's the same thing.
                          </span>
                          <div>
                            <Button size="sm" variant="outline" disabled={links.busy} onClick={() => void link(entry.newEdition!.clauseId!)}>
                              <Link2 className="size-4" /> Link it
                            </Button>
                          </div>
                        </>
                      ) : (
                        <span className="min-w-0 flex-1">
                          <span className="font-semibold">New edition:</span>{" "}
                          {entry.newEdition.bookName} replaces this edition, but {entry.label} isn't in its index.{" "}
                          <a href={`/standards/book/${entry.newEdition.bookId}`} className="font-medium text-primary hover:underline">
                            Add it there
                          </a>
                          , or search for where it moved below.
                        </span>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          {note.canEdit && (
            <div className="flex flex-col gap-2 px-4 py-4 sm:px-5">
              <span className="text-sm font-medium">Link a clause</span>
              <ClauseSearch onPick={(hit) => void link(hit.clauseId)} exclude={note.links.map((entry) => entry.clauseId).filter((id): id is string => !!id)} />
              <Alert variant="error">{links.error}</Alert>
            </div>
          )}
        </Section>

        {note.canEdit && (
          <Section title="Delete Note">
            {sure ? (
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => setSure(false)}>
                  Keep it
                </Button>
                <Button
                  variant="destructive"
                  disabled={save.busy}
                  onClick={() =>
                    void save.run(async () => {
                      await api(`/standards/notes/${note.id}`, { method: "DELETE" });
                      window.location.href = "/standards/notes";
                    })
                  }
                >
                  Yes, delete it
                </Button>
              </div>
            ) : (
              <div>
                <Button variant="outline" className="text-destructive" onClick={() => setSure(true)}>
                  <Trash2 className="size-4" /> Delete Note
                </Button>
              </div>
            )}
          </Section>
        )}
      </Stack>
    </>
  );
}

"use client";

// Add or change a Standards book (docs/standards-block.md "Books"). Each
// edition is its own book. "AS/NZS 3000:2018" in the Standard box is split
// into code and version. A new edition can replace an older one you have:
// that one is marked Superseded by it.
import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Alert, Button, Field, Segmented, SelectField, Sheet, SheetContent, api, useAction } from "@grid/ui";
import type { Amendment } from "../clause-text";
import type { BookJson } from "../service";

export function BookForm({
  book,
  books,
  canAddForBusiness,
  onClose,
}: {
  book: BookJson | null;
  /** Every book you can see, for "Replaces an older edition". */
  books: BookJson[];
  canAddForBusiness: boolean;
  onClose: () => void;
}) {
  const [owner, setOwner] = useState<"me" | "business">(book ? (book.owner === "business" ? "business" : "me") : "me");
  const [code, setCode] = useState(book ? book.name : "");
  const [title, setTitle] = useState(book?.title ?? "");
  const [amendments, setAmendments] = useState<Amendment[]>(book?.amendments ?? []);
  const [whereMyCopyIs, setWhereMyCopyIs] = useState(book?.whereMyCopyIs ?? "");
  const [supersedesId, setSupersedesId] = useState("");
  const action = useAction();

  // Older editions of what's typed, still Current, that this one could replace.
  const typedCode = code.split(":")[0]!.trim().toLowerCase();
  const olderEditions = books.filter((entry) => entry.id !== book?.id && entry.canEdit && entry.current && typedCode && entry.code.toLowerCase() === typedCode);

  const save = () =>
    action.run(async () => {
      const body = {
        owner,
        code,
        title,
        amendments: amendments.filter((amendment) => amendment.number.trim()),
        whereMyCopyIs: whereMyCopyIs || null,
        supersedesId: supersedesId || null,
      };
      const saved = book ? await api<{ id: string }>(`/standards/books/${book.id}`, { method: "PUT", body }) : await api<{ id: string }>("/standards/books", { body });
      window.location.href = `/standards/book/${saved.id}`;
    });

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        title={book ? `Change ${book.name}` : "Add a book"}
        description={book ? undefined : "One edition of a Standard. Add each edition you own as its own book."}
        footer={
          <Button size="lg" className="w-full" disabled={!code.trim() || action.busy} onClick={() => void save()}>
            {book ? "Save" : "Add book"}
          </Button>
        }
      >
        <form
          className="flex flex-col gap-4 px-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (code.trim()) void save();
          }}
        >
          {!book && canAddForBusiness && (
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">Whose book</span>
              <Segmented
                label="Whose book"
                value={owner}
                onChange={setOwner}
                items={[
                  { value: "me", label: "My own" },
                  { value: "business", label: "The business's" },
                ]}
              />
              <p className="text-sm text-muted-foreground">{owner === "me" ? "Yours, like your Wallet: it goes with you. You can share it with the team." : "The whole team sees it."}</p>
            </div>
          )}
          <Field label="Standard and edition" placeholder="e.g. AS/NZS 3000:2018" value={code} autoFocus={!book} onChange={(event) => setCode(event.target.value)} hint="The code, a colon, then the edition's year." />
          <Field label="Title" placeholder="e.g. Wiring Rules" value={title} onChange={(event) => setTitle(event.target.value)} />

          <div className="flex flex-col gap-2 lg:max-w-2xl">
            <span className="text-sm font-medium">Amendments</span>
            {amendments.map((amendment, index) => (
              <div key={index} className="flex items-end gap-2">
                <div className="w-20 shrink-0">
                  <Field label="Amdt" placeholder="1" value={amendment.number} onChange={(event) => setAmendments(amendments.map((entry, position) => (position === index ? { ...entry, number: event.target.value } : entry)))} />
                </div>
                <div className="w-24 shrink-0">
                  <Field label="Year" placeholder="2021" inputMode="numeric" value={amendment.year} onChange={(event) => setAmendments(amendments.map((entry, position) => (position === index ? { ...entry, year: event.target.value } : entry)))} />
                </div>
                <div className="min-w-0 flex-1">
                  <Field label="Note" placeholder="Optional" value={amendment.note} onChange={(event) => setAmendments(amendments.map((entry, position) => (position === index ? { ...entry, note: event.target.value } : entry)))} />
                </div>
                <Button type="button" variant="outline" size="icon" aria-label="Remove this amendment" onClick={() => setAmendments(amendments.filter((_, position) => position !== index))}>
                  <X className="size-4" />
                </Button>
              </div>
            ))}
            <div>
              <Button type="button" variant="ghost" size="sm" onClick={() => setAmendments([...amendments, { number: String(amendments.length + 1), year: "", note: "" }])}>
                <Plus className="size-4" /> Add an amendment
              </Button>
            </div>
          </div>

          {owner === "me" && (
            <Field label="Where my copy is" placeholder="e.g. Laptop, Adobe · Printed copy in the ute" value={whereMyCopyIs} onChange={(event) => setWhereMyCopyIs(event.target.value)} hint="Optional. Bought Standards are locked PDFs, so Grid keeps the clause index and you read the words in your own copy." />
          )}
          {owner === "business" && (
            <Field label="Where the copy is" placeholder="e.g. Office PC · Shelf in the office" value={whereMyCopyIs} onChange={(event) => setWhereMyCopyIs(event.target.value)} hint="Optional. So the team knows where to read it." />
          )}

          {olderEditions.length > 0 && (
            <SelectField
              label="Replaces an older edition?"
              hint="That edition is marked Superseded by this one. It stays for old jobs."
              value={supersedesId}
              onChange={(event) => setSupersedesId(event.target.value)}
              options={[{ value: "", label: "No" }, ...olderEditions.map((entry) => ({ value: entry.id, label: `Yes: ${entry.name}${entry.title ? ` ${entry.title}` : ""}` }))]}
            />
          )}
          <Alert variant="error">{action.error}</Alert>
        </form>
      </SheetContent>
    </Sheet>
  );
}

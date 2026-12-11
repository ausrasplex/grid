"use client";

// Unlocked PDFs on a book (docs/standards-block.md "Unlocked PDFs"):
//   PdfCard       on the book's page: add, reading…, open, check found clauses, replace, remove
//   PdfViewer     /standards/book/<id>/pdf[/<page>]: the pages, with find on page
//   CheckGuesses  /standards/book/<id>/pdf/check: the clauses Grid found, to tick and add
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, FileText, ListChecks, RefreshCw, Trash2, Upload } from "lucide-react";
import { Alert, Badge, Button, Checkbox, EmptyState, PageHeader, PageViewer, SearchInput, Section, Stack, api, buttonVariants, cn, rowLines, useAction, type FindMatch } from "@grid/ui";
import type { GuessJson, PdfStateJson } from "../pdfs";
import type { BookJson } from "../service";

/** Uploads one PDF with progress. My own book's PDF is my own upload (?for=me). */
function uploadPdf(file: File, personal: boolean, onProgress: (percent: number) => void): Promise<{ id: string }> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", personal ? "/api/files?for=me" : "/api/files");
    request.upload.onprogress = (event) => event.lengthComputable && onProgress(Math.round((event.loaded / event.total) * 100));
    request.onload = () => {
      let data: { id?: string; error?: { message?: string } } = {};
      try {
        data = JSON.parse(request.responseText);
      } catch {
        /* not JSON */
      }
      if (request.status >= 200 && request.status < 300 && data.id) resolve({ id: data.id });
      else reject(new Error(data.error?.message ?? `Upload failed (${request.status})`));
    };
    request.onerror = () => reject(new Error("Upload failed: check your connection"));
    const form = new FormData();
    form.append("file", file);
    request.send(form);
  });
}

const STATUS_WORDS: Record<string, string> = {
  READING: "Reading the PDF. This takes a minute or two for a big book.",
  LOCKED: "This PDF is locked (DRM or a password), so Grid can't read it. Bought Standards are locked to your own computer: keep using the clause index here, and your own copy for the words.",
  NO_TEXT: "There are no words in this PDF: it looks like a scan. Reading scans comes later.",
  FAILED: "Grid couldn't read this PDF. Try Read again, or another copy of it.",
};

export function PdfCard({ book, initial }: { book: BookJson; initial: PdfStateJson }) {
  const [state, setState] = useState(initial);
  const [percent, setPercent] = useState<number | null>(null);
  const [sure, setSure] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const action = useAction();

  // While it's being read, look again every few seconds.
  useEffect(() => {
    if (state.status !== "READING") return;
    const timer = setInterval(() => {
      void api<PdfStateJson>(`/standards/books/${book.id}/pdf`).then(setState).catch(() => undefined);
    }, 3000);
    return () => clearInterval(timer);
  }, [state.status, book.id]);

  const upload = (file: File) =>
    action.run(async () => {
      setPercent(0);
      try {
        const saved = await uploadPdf(file, book.owner === "mine", setPercent);
        setState(await api<PdfStateJson>(`/standards/books/${book.id}/pdf`, { method: "PUT", body: { fileId: saved.id } }));
      } finally {
        setPercent(null);
      }
    });

  const picked = (
    <input
      ref={picker}
      type="file"
      accept="application/pdf,.pdf"
      className="hidden"
      onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) void upload(file);
      }}
    />
  );

  if (!state.status) {
    if (!book.canEdit) return null;
    return (
      <Section title="PDF" description="An unlocked PDF of this book, like Service & Installation Rules or regulations, is read so you can search it and open it at a clause. Bought Standards are locked and won't open here.">
        {picked}
        <div className="flex flex-col gap-3">
          <div>
            <Button variant="outline" disabled={action.busy} onClick={() => picker.current?.click()}>
              <Upload className="size-4" /> {percent !== null ? `Uploading ${percent}%` : "Add an unlocked PDF"}
            </Button>
          </div>
          <Alert variant="error">{action.error}</Alert>
        </div>
      </Section>
    );
  }

  return (
    <Section title="PDF" description={state.fileName ? `${state.fileName}${state.pageCount ? ` · ${state.pageCount} pages` : ""}` : undefined}>
      {picked}
      <div className="flex flex-col gap-3">
        {state.status !== "READY" && (
          <Alert variant={state.status === "READING" ? "info" : "notice"}>{STATUS_WORDS[state.status] ?? STATUS_WORDS.FAILED}</Alert>
        )}
        <div className="flex flex-wrap gap-2">
          {state.status === "READY" && (
            <a href={`/standards/book/${book.id}/pdf`} className={buttonVariants({ variant: "outline" })}>
              <FileText className="size-4" /> Open PDF
            </a>
          )}
          {state.status === "READY" && book.canEdit && state.newGuesses > 0 && (
            <a href={`/standards/book/${book.id}/pdf/check`} className={buttonVariants()}>
              <ListChecks className="size-4" /> Check {state.newGuesses} clause{state.newGuesses === 1 ? "" : "s"} found
            </a>
          )}
          {book.canEdit && state.status === "FAILED" && (
            <Button variant="outline" disabled={action.busy} onClick={() => void action.run(async () => setState(await api<PdfStateJson>(`/standards/books/${book.id}/pdf/read-again`, { method: "POST" })))}>
              <RefreshCw className="size-4" /> Read again
            </Button>
          )}
          {book.canEdit && state.status !== "READING" && (
            <Button variant="outline" disabled={action.busy} onClick={() => picker.current?.click()}>
              <Upload className="size-4" /> {percent !== null ? `Uploading ${percent}%` : "Replace"}
            </Button>
          )}
          {book.canEdit &&
            (sure ? (
              <>
                <Button variant="outline" onClick={() => setSure(false)}>
                  Keep it
                </Button>
                <Button
                  variant="destructive"
                  disabled={action.busy}
                  onClick={() =>
                    void action.run(async () => {
                      setState(await api<PdfStateJson>(`/standards/books/${book.id}/pdf`, { method: "DELETE" }));
                      setSure(false);
                    })
                  }
                >
                  Yes, remove the PDF
                </Button>
              </>
            ) : (
              <Button variant="ghost" className="text-destructive" onClick={() => setSure(true)}>
                <Trash2 className="size-4" /> Remove PDF
              </Button>
            ))}
        </div>
        {state.status === "READY" && state.newGuesses === 0 && book.canEdit && <p className="text-sm text-muted-foreground">Every clause Grid found in it is in the index.</p>}
        <Alert variant="error">{action.error}</Alert>
      </div>
    </Section>
  );
}

export function PdfViewer({ book, pages, startPage, startQuery = null }: { book: BookJson; pages: [number, number][] | null; startPage: number | null; startQuery?: string | null }) {
  const find = async (query: string): Promise<{ matches: FindMatch[]; ready: boolean }> => api(`/standards/books/${book.id}/pdf/find?${new URLSearchParams({ text: query })}`);
  return (
    <>
      <PageHeader
        title={`${book.name}${book.title ? ` ${book.title}` : ""}`}
        meta={
          <a href={`/standards/book/${book.id}`} className="inline-flex items-center gap-1 hover:underline">
            <ArrowLeft className="size-3.5" /> The book
          </a>
        }
      />
      {pages ? (
        <PageViewer
          title={book.name}
          pages={pages.map(([width, height], index) => ({ src: `/api/standards/books/${book.id}/pdf/pages/p${index + 1}.jpg`, width, height }))}
          find={find}
          start={startPage || startQuery ? { page: startPage ?? undefined, query: startQuery ?? undefined } : null}
        />
      ) : (
        <EmptyState title="The PDF isn't ready yet">It's still being read, or there's a problem with it. See the book's page.</EmptyState>
      )}
    </>
  );
}

const keyOf = (guess: GuessJson) => `${guess.kind}|${guess.number}`;

export function CheckGuesses({ book, guesses }: { book: BookJson; guesses: GuessJson[] }) {
  const fresh = guesses.filter((guess) => !guess.inIndex);
  const inIndex = guesses.filter((guess) => guess.inIndex);
  // New ones start ticked; ones already in the index can have their PDF page filled in.
  const [ticked, setTicked] = useState<Set<string>>(() => new Set(fresh.map(keyOf)));
  const [filter, setFilter] = useState("");
  const [showKnown, setShowKnown] = useState(false);
  const action = useAction();
  const shown = useMemo(() => {
    const words = filter.trim().toLowerCase();
    const list = showKnown ? guesses : fresh;
    return words ? list.filter((guess) => `${guess.label} ${guess.heading}`.toLowerCase().includes(words)) : list;
  }, [filter, guesses, fresh, showKnown]);
  const toggle = (key: string) =>
    setTicked((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const add = () =>
    action.run(async () => {
      const clauses = guesses.filter((guess) => ticked.has(keyOf(guess))).map(({ kind, number, heading, pdfPage, page }) => ({ kind, number, heading, pdfPage, page }));
      await api(`/standards/books/${book.id}/pdf/guesses`, { body: { clauses } });
      window.location.href = `/standards/book/${book.id}`;
    });

  return (
    <>
      <PageHeader
        title="Clauses found in the PDF"
        meta={
          <a href={`/standards/book/${book.id}`} className="inline-flex items-center gap-1 hover:underline">
            <ArrowLeft className="size-3.5" /> {book.name}
          </a>
        }
        subtitle="Grid's best guess from the headings. Untick anything that isn't a clause; you can change headings later."
      />
      <Stack>
        {guesses.length === 0 ? (
          <EmptyState title="No clauses found">Grid couldn't spot numbered headings in this PDF. Type the clauses in on the book's page instead.</EmptyState>
        ) : (
          <>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <SearchInput label="Filter" placeholder="Filter, e.g. 3.7 or earthing" value={filter} onChange={(event) => setFilter(event.target.value)} className="min-w-0 flex-1" />
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => setTicked(new Set([...ticked, ...shown.map(keyOf)]))}>
                  Tick all shown
                </Button>
                <Button variant="outline" size="sm" onClick={() => setTicked(new Set([...ticked].filter((key) => !shown.some((guess) => keyOf(guess) === key))))}>
                  Untick all shown
                </Button>
              </div>
            </div>
            <Section title={`${fresh.length} new`} description={inIndex.length ? `${inIndex.length} more are already in the index.` : undefined} flush>
              <ul className={rowLines}>
                {shown.map((guess) => {
                  const key = keyOf(guess);
                  return (
                    <li key={key}>
                      <label className={cn("flex min-h-touch cursor-pointer items-center gap-3 px-4 py-2.5 hover:bg-hover sm:px-5", !ticked.has(key) && "opacity-60")}>
                        <Checkbox checked={ticked.has(key)} onCheckedChange={() => toggle(key)} aria-label={`${guess.label} ${guess.heading}`} />
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="break-words">
                            <span className="font-semibold">{guess.label}</span> {guess.heading}
                          </span>
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                            {[guess.pdfPage ? `PDF page ${guess.pdfPage}` : "Only in the contents", guess.page ? `printed page ${guess.page}` : null].filter(Boolean).join(" · ")}
                            {guess.inIndex && <Badge variant="outline">In the index: fills in its pages</Badge>}
                          </span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
              {inIndex.length > 0 && (
                <div className="px-4 py-3 sm:px-5">
                  <Button variant="ghost" size="sm" onClick={() => setShowKnown(!showKnown)}>
                    {showKnown ? "Hide ones already in the index" : `Show ${inIndex.length} already in the index`}
                  </Button>
                </div>
              )}
            </Section>
            <Alert variant="error">{action.error}</Alert>
            <div className="sticky bottom-24 z-10 flex flex-col sm:static sm:flex-row sm:justify-end md:bottom-4">
              <Button size="lg" className="w-full shadow-lg sm:w-auto sm:shadow-sm" disabled={!ticked.size || action.busy} onClick={() => void add()}>
                Add {ticked.size} clause{ticked.size === 1 ? "" : "s"}
              </Button>
            </div>
          </>
        )}
      </Stack>
    </>
  );
}

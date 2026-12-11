// Standards pages and the panel on Job settings (docs/standards-block.md).
//   /standards               search, Books and Notes
//   /standards/notes         the same, on Notes
//   /standards/book/<id>     one book: details, sharing, editions, its PDF, clauses
//   /standards/book/<id>/pdf[/<page>[/<words>]]   the unlocked PDF, open at a page, the words found marked
//   /standards/book/<id>/pdf/check      the clauses found in it, to tick and add
//   /standards/clause/<id>   one clause: page in the copy, Notes, other editions
//   /standards/note/<id>     one Standards Note and its clauses
//   panel "job.settings"     the job's Standards editions

import { can, forbidden, notFound } from "@grid/core";
import type { BlockPages, BlockPanels } from "@grid/ui";
import type { JobSettingsPanelProps } from "@grid/block-projects";
import { guesses, pdfState, viewerPages } from "../pdfs";
import { getBook, getClause, getNote, jobEditions, listBooks, listNotes } from "../service";
import { BookPage } from "./BookPage";
import { CheckGuesses, PdfViewer } from "./BookPdf";
import { ClausePage } from "./ClausePage";
import { JobEditions } from "./JobEditions";
import { NotePage } from "./NotePage";
import { StandardsHome } from "./StandardsHome";

const json = <T,>(value: unknown): T => JSON.parse(JSON.stringify(value)) as T;

const mustView = (ctx: Parameters<typeof can>[0]) => {
  if (!can(ctx, "standards.view")) throw forbidden("You don't have permission to see Standards.");
};

export const pages: BlockPages = {
  "": async ({ ctx, params: [sub] }) => {
    mustView(ctx);
    if (sub && sub !== "notes") throw notFound();
    const [books, notes] = await Promise.all([listBooks(ctx), listNotes(ctx)]);
    return (
      <StandardsHome
        books={books}
        notes={notes}
        canAddForBusiness={can(ctx, "standards.books.manage") && !!ctx.companyId}
        canWriteForBusiness={can(ctx, "standards.notes.share") && !!ctx.companyId}
        solo={ctx.solo}
        startTab={sub === "notes" ? "notes" : "books"}
      />
    );
  },

  // /standards/book/<id>, …/pdf[/<page>] (the viewer), …/pdf/check (clauses found in the PDF)
  book: async ({ ctx, params: [bookId, sub, arg, words] }) => {
    mustView(ctx);
    if (!bookId) throw notFound();
    if (sub === "pdf") {
      const { book } = await getBook(ctx, bookId);
      if (arg === "check") {
        if (!book.canEdit) throw forbidden("Only whoever looks after this book can add clauses to it.");
        return <CheckGuesses book={book} guesses={await guesses(ctx, bookId)} />;
      }
      const startPage = arg && /^\d+$/.test(arg) ? Number(arg) : null;
      // …/pdf/<page>/<words>: from a search, the words found are marked on the page.
      let findWords: string | null = null;
      try {
        findWords = words ? decodeURIComponent(words) : null;
      } catch {
        findWords = null;
      }
      return <PdfViewer book={book} pages={await viewerPages(ctx, bookId)} startPage={startPage} startQuery={findWords} />;
    }
    if (sub) throw notFound();
    const [{ book, clauses, editions, supersedes }, books, pdf] = await Promise.all([getBook(ctx, bookId), listBooks(ctx), pdfState(ctx, bookId)]);
    return <BookPage book={book} initialClauses={clauses} editions={editions} supersedes={supersedes} books={books} pdf={pdf} canAddForBusiness={can(ctx, "standards.books.manage") && !!ctx.companyId} solo={ctx.solo} />;
  },

  clause: async ({ ctx, params: [clauseId] }) => {
    mustView(ctx);
    if (!clauseId) throw notFound();
    const [found, notes] = await Promise.all([getClause(ctx, clauseId), listNotes(ctx)]);
    const writeForBusiness = can(ctx, "standards.notes.share");
    return (
      <ClausePage
        clause={found.clause}
        book={found.book}
        notes={found.notes}
        usedOn={found.usedOn}
        otherEditions={found.otherEditions}
        // Notes this person can add to: their own, and the team's if they write for the business.
        myNotes={notes.filter((note) => note.scope === "mine" || writeForBusiness)}
        canWriteForBusiness={writeForBusiness && !!ctx.companyId}
        solo={ctx.solo}
      />
    );
  },

  note: async ({ ctx, params: [noteId] }) => {
    mustView(ctx);
    if (!noteId) throw notFound();
    return <NotePage initial={json(await getNote(ctx, noteId))} solo={ctx.solo} />;
  },
};

export const panels: BlockPanels = {
  // Job settings: which edition of each Standard the job is built to.
  "job.settings": async (props) => {
    const { ctx, job } = props as typeof props & JobSettingsPanelProps;
    if (!can(ctx, "standards.view")) return null;
    const { editions, choices } = await jobEditions(ctx, job.id);
    // Nothing to choose and nothing set: no card.
    if (!editions.length && !choices.some((choice) => choice.books.length > 1)) return null;
    return <JobEditions jobId={job.id} initial={editions} choices={choices} />;
  },
};

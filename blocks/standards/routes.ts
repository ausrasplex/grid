import type { Routes } from "@grid/core";
import * as pdfs from "./pdfs";
import * as search from "./search";
import * as service from "./service";
import { bookSchema, guessesSchema, pdfSchema, clauseSchema, jobEditionSchema, linkSchema, noteSchema, shareSchema, supersededSchema } from "./validation";

// /api/standards/… (docs/standards-block.md). Everything needs standards.view;
// the service checks whose book or Note it is.
const view = "standards.view";

export const routes: Routes = {
  "GET /books": { permission: view, handler: (ctx) => service.listBooks(ctx) },
  "POST /books": { permission: view, handler: (ctx, request) => service.saveBook(ctx, null, bookSchema.parse(request.body)) },
  "GET /books/:id": { permission: view, handler: (ctx, request) => service.getBook(ctx, request.params.id!) },
  "PUT /books/:id": { permission: view, handler: (ctx, request) => service.saveBook(ctx, request.params.id!, bookSchema.parse(request.body)) },
  "DELETE /books/:id": { permission: view, handler: (ctx, request) => service.deleteBook(ctx, request.params.id!) },
  "PUT /books/:id/superseded": { permission: view, handler: (ctx, request) => service.setSuperseded(ctx, request.params.id!, supersededSchema.parse(request.body).supersededById) },
  "PUT /books/:id/share": { permission: view, handler: (ctx, request) => service.setShared(ctx, request.params.id!, shareSchema.parse(request.body).shared) },
  // Unlocked PDFs (Part 2).
  "GET /books/:id/pdf": { permission: view, handler: (ctx, request) => pdfs.pdfState(ctx, request.params.id!) },
  "PUT /books/:id/pdf": { permission: view, handler: (ctx, request) => pdfs.attachPdf(ctx, request.params.id!, pdfSchema.parse(request.body).fileId) },
  "DELETE /books/:id/pdf": { permission: view, handler: (ctx, request) => pdfs.removePdf(ctx, request.params.id!) },
  "POST /books/:id/pdf/read-again": { permission: view, handler: (ctx, request) => pdfs.readAgain(ctx, request.params.id!) },
  "GET /books/:id/pdf/guesses": { permission: view, handler: (ctx, request) => pdfs.guesses(ctx, request.params.id!) },
  "POST /books/:id/pdf/guesses": { permission: view, handler: (ctx, request) => pdfs.addGuesses(ctx, request.params.id!, guessesSchema.parse(request.body).clauses) },
  "GET /books/:id/pdf/pages": { permission: view, handler: (ctx, request) => pdfs.viewerPages(ctx, request.params.id!) },
  "GET /books/:id/pdf/pages/:name": { permission: view, handler: (ctx, request) => pdfs.pageResponse(ctx, request.params.id!, request.params.name!) },
  "GET /books/:id/pdf/find": { permission: view, handler: (ctx, request) => pdfs.findInPdf(ctx, request.params.id!, request.query.get("text") ?? "") },
  "POST /books/:id/clauses": { permission: view, handler: (ctx, request) => service.addClause(ctx, request.params.id!, clauseSchema.parse(request.body)) },

  "GET /clauses/:id": { permission: view, handler: (ctx, request) => service.getClause(ctx, request.params.id!) },
  "PUT /clauses/:id": { permission: view, handler: (ctx, request) => service.updateClause(ctx, request.params.id!, clauseSchema.parse(request.body)) },
  "DELETE /clauses/:id": { permission: view, handler: (ctx, request) => service.deleteClause(ctx, request.params.id!) },

  "GET /notes": { permission: view, handler: (ctx) => service.listNotes(ctx) },
  "POST /notes": { permission: view, handler: (ctx, request) => service.saveNote(ctx, null, noteSchema.parse(request.body)) },
  "GET /notes/:id": { permission: view, handler: (ctx, request) => service.getNote(ctx, request.params.id!) },
  "PUT /notes/:id": { permission: view, handler: (ctx, request) => service.saveNote(ctx, request.params.id!, noteSchema.parse(request.body)) },
  "DELETE /notes/:id": { permission: view, handler: (ctx, request) => service.deleteNote(ctx, request.params.id!) },
  "POST /notes/:id/links": { permission: view, handler: (ctx, request) => service.linkClause(ctx, request.params.id!, linkSchema.parse(request.body).clauseId) },
  "DELETE /notes/:id/links/:linkId": { permission: view, handler: (ctx, request) => service.unlinkClause(ctx, request.params.id!, request.params.linkId!) },

  // Clauses, Notes and PDF pages at once (/standards' search). ?text=…&job=<project id>
  "GET /search/all": { permission: view, handler: (ctx, request) => search.searchEverything(ctx, request.query.get("text") ?? "", request.query.get("job")) },
  // Clauses only (pickers). ?text=3.7.2&job=<project id>
  "GET /search": { permission: view, handler: (ctx, request) => service.searchClauses(ctx, request.query.get("text") ?? "", { projectId: request.query.get("job") }) },

  "GET /jobs/:jobId/editions": { permission: view, handler: (ctx, request) => service.jobEditions(ctx, request.params.jobId!) },
  "PUT /jobs/:jobId/editions": {
    permission: "projects.edit",
    handler: (ctx, request) => {
      const input = jobEditionSchema.parse(request.body);
      return service.setJobEdition(ctx, request.params.jobId!, input.code, input.bookId);
    },
  },
};

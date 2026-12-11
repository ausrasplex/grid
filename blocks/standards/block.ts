import { defineBlock } from "@grid/core";

// Standards (docs/standards-block.md): the Standards books you and your
// business own (AS/NZS 3000:2018 Wiring Rules…), each edition its own book,
// with a clause index you build (numbers and headings, never the words:
// bought Standards are locked PDFs), Standards Notes linked to clauses, and
// the edition of each Standard a job is built to. Reports, quotes and the
// Checklist reach it through the core standardsLookup hook.
export default defineBlock({
  id: "standards",
  name: "Standards",
  version: "1.0.0",
  description: "Your Standards books and their clauses, your own notes on them, and which edition each job is built to. Search a clause and put it on a report.",
  dependsOn: ["projects"],
  permissions: [
    { key: "standards.view", label: "See and search Standards", description: "And keep your own books and Notes" },
    { key: "standards.books.manage", label: "Look after the business's Standards books", description: "Add, change and remove the books the whole team sees" },
    { key: "standards.notes.share", label: "Write Notes for the whole team", description: "Standards Notes the business keeps, not just your own" },
  ],
  grants: {
    FOREMAN: ["standards.view", "standards.books.manage", "standards.notes.share"],
    EMPLOYEE: ["standards.view", "standards.notes.share"],
    VIEWER: ["standards.view"],
  },
  menus: [
    {
      id: "standards.books",
      slot: "sidebar.main",
      keywords: ["AS/NZS", "wiring rules", "3000", "clause", "standards", "codes"],
      label: "Standards",
      icon: "book",
      href: "/standards",
      permission: "standards.view",
      prominence: "main",
      order: 47,
    },
  ],
  routes: async () => (await import("./routes")).routes,
  // An unlocked PDF on a book: anyone who can see the book can open it.
  fileAccess: async () => (await import("./pdfs")).canReadBookFile,
  jobs: async () => ({
    // Reads an unlocked PDF once: text for search, word boxes, page pictures (docs/standards-block.md "Unlocked PDFs").
    "standards.readPdf": { handler: async (data) => (await import("./pdfs")).readPdf(String(data.bookId)), expireInSeconds: 30 * 60, retryLimit: 1 },
  }),
  standardsLookup: async () => (await import("./service")).standardsLookup,
  // Clauses, Notes and PDF pages in Jump to search, for a quick look-up on site.
  jumpSearch: async () => (await import("./search")).jumpSearch,
  on: {
    // Their own books stop being shared with a business they've left.
    "companies.member.removed": async (payload) => (await import("./service")).memberLeft(payload),
  },
  cleanup: async () => {
    const service = await import("./service");
    return { purgeProject: service.purgeProject, companyUsage: service.companyUsage, purgeCompany: service.purgeCompany };
  },
});

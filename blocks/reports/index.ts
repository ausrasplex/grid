// Public API for blocks that depend on "reports" (none yet).
export { reportNumber, revisionLetter, type ReportItemJson, type ReportJson, type StandardRefJson } from "./service";
export { referenceLine, standardName, splitStandardName } from "./standards-text";
export { booksToMove, markBooksMoved } from "./lists";

/** What "reports.issued" carries: the Checklist Block adds the items (docs/reports-block.md "The Checklist"). */
export interface ReportIssuedPayload {
  reportId: string;
  projectId: string;
  /** Settings › Reports' switch: add the items to the job's Checklist. */
  addToChecklist: boolean;
  items: { id: string; title: string }[];
}

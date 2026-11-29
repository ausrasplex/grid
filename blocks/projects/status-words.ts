// What a job's status says on screen. A Quoting job that only has Estimates
// so far says "Estimating" (docs/kits-block.md "Estimates"); its status is
// still QUOTING underneath, so everything that checks for Quoting still works.

export type JobStatus = "ACTIVE" | "COMPLETED" | "QUOTING" | "NOT_WON";

/** "Finished", "Quoting", "Estimating", "Not won", or null for an active job. */
export function jobStatusWord(status: JobStatus, quoteStage?: string | null): string | null {
  if (status === "QUOTING") return quoteStage === "ESTIMATING" ? "Estimating" : "Quoting";
  return status === "COMPLETED" ? "Finished" : status === "NOT_WON" ? "Not won" : null;
}

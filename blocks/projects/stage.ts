// A job's stage before the work starts (docs/stage-2-projects.md "Job first,
// then quote"): New → Quoted → Active. Plain rules, no database, so they're
// tested on their own (test/stage.test.ts).

export type JobStage = "NEW" | "QUOTED";

const STAGE_WORD: Record<JobStage, string> = { NEW: "New", QUOTED: "Quoted" };

/** The stored stage, checked: anything else is Active (null). */
export function asStage(stage: string | null | undefined): JobStage | null {
  return stage === "NEW" || stage === "QUOTED" ? stage : null;
}

/** "New", "Quoted" or "Active": the word for an active job, from its stage. */
export function stageWord(stage: string | null | undefined): string {
  const checked = asStage(stage);
  return checked ? STAGE_WORD[checked] : "Active";
}

/**
 * Where a job's stage goes when asked to move, or undefined to stay put. It
 * only goes forwards (New → Quoted → Active), except a quote that's no longer
 * with the client takes Quoted back to New. Once Active it stays Active.
 */
export function nextStage(current: string | null | undefined, wanted: JobStage | null): JobStage | null | undefined {
  const from = asStage(current);
  if (from === null || from === wanted) return undefined;
  if (wanted === "QUOTED" && from !== "NEW") return undefined;
  if (wanted === "NEW" && from !== "QUOTED") return undefined;
  return wanted;
}

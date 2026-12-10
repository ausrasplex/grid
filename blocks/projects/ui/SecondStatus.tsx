// A job's second status as a small chip ("Scheduled", "To be booked"),
// shown after Active. Works on server and client pages (no hooks).
import type { JobSecondStatus } from "@grid/core";
import { cn } from "@grid/ui";

const TONE: Record<JobSecondStatus["tone"], string> = {
  default: "border-transparent bg-primary/15 text-foreground",
  warning: "border-transparent bg-warning/20 text-foreground",
  muted: "border-transparent bg-muted text-muted-foreground",
};

/**
 * "Scheduled" (with "Active •" when asked: on its own, like the job page).
 * `lead` replaces "Active" for a job that hasn't started: "New • Scheduled".
 */
export function SecondStatus({
  status,
  withActive = false,
  withHint = false,
  lead = "Active",
  className,
}: {
  status: JobSecondStatus;
  withActive?: boolean;
  withHint?: boolean;
  lead?: string;
  className?: string;
}) {
  return (
    <span
      title={[`${lead} • ${status.label}`, status.hint].filter(Boolean).join(" · ")}
      className={cn("inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-xs font-semibold whitespace-nowrap", TONE[status.tone], className)}
    >
      {withActive ? `${lead} • ${status.label}` : status.label}
      {withHint && status.hint ? <span className="ml-1 font-normal opacity-80">· {status.hint}</span> : null}
    </span>
  );
}

/**
 * An active job that hasn't started yet: "New" or "Quoted" (docs/stage-2-projects.md
 * "Job first, then quote"). Shown where an active job would show nothing, or
 * before its second status in lists.
 */
export function StageChip({ word, className }: { word: string; className?: string }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center rounded-full border border-transparent bg-muted px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-foreground", className)}>
      {word}
    </span>
  );
}

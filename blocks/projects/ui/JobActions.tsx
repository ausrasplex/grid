"use client";

// Finish / reopen a job, archive / restore a finished one (phase 2e), and
// copy its link (a quick-route code).

import { useState } from "react";
import type { JobLeftover } from "@grid/core";
import { CalendarDays, Check, Copy, ListChecks } from "lucide-react";
import { Alert, Button, FormActions, Icon, Sheet, SheetContent, api, cn, formatBytes, useAction } from "@grid/ui";

export function FinishJob({
  jobId,
  status,
  archived,
  archiveBytes,
  siteName,
  lastActiveHere,
}: {
  jobId: string;
  status: "ACTIVE" | "COMPLETED";
  archived: boolean;
  /** What archiving would free (plan tiles, page pictures). */
  archiveBytes: number;
  siteName: string;
  lastActiveHere: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [archiving, setArchiving] = useState(false);
  /** What's still open on the job (null while asking). */
  const [leftovers, setLeftovers] = useState<JobLeftover[] | null>(null);
  const action = useAction();
  const set = (next: "ACTIVE" | "COMPLETED", tidy?: "done" | "leave") =>
    action.run(async () => {
      await api(`/projects/${jobId}/status`, { body: { status: next, ...(tidy ? { tidy } : {}) } });
      window.location.reload();
      return true;
    });

  // Finish job: ask what's still open first (unticked items, visits still booked).
  const startFinishing = () => {
    setLeftovers(null);
    setOpen(true);
    api<JobLeftover[]>(`/projects/${jobId}/leftovers`)
      .then(setLeftovers)
      .catch(() => setLeftovers([]));
  };

  const post = (what: "archive" | "restore") =>
    action.run(async () => {
      await api(`/projects/${jobId}/${what}`, { body: {} });
      window.location.reload();
      return true;
    });

  if (status === "COMPLETED") {
    const frees = archiveBytes > 0 ? `about ${formatBytes(archiveBytes)}` : "the space";
    return (
      <div className="flex flex-col gap-2">
        <Button variant="outline" size="lg" block disabled={action.busy} onClick={() => set("ACTIVE")}>
          <Icon name="reopen" /> Reopen job
        </Button>
        {archived ? (
          <Button variant="outline" size="lg" block disabled={action.busy} onClick={() => post("restore")}>
            <Icon name="archive" /> {action.busy ? "Restoring…" : "Restore job"}
          </Button>
        ) : (
          <Button variant="outline" size="lg" block disabled={action.busy} onClick={() => setArchiving(true)}>
            <Icon name="archive" /> Archive job
          </Button>
        )}
        <Alert variant="error">{action.error}</Alert>
        <Sheet open={archiving} onOpenChange={setArchiving}>
          <SheetContent
            desktop="dialog"
            title="Archive this job?"
            description={`Frees ${frees} used by plan tiles and document pages. Nothing is lost: every upload, photo, markup and note stays. Opening a plan or document draws it again for a quick look, then it's removed again after a while. Restore the job to keep everything drawn.`}
          >
            <div className="flex flex-col gap-3 px-2 pt-2">
              <Alert variant="error">{action.error}</Alert>
              <FormActions>
                <Button variant="outline" size="lg" onClick={() => setArchiving(false)}>
                  Not now
                </Button>
                <Button size="lg" disabled={action.busy} onClick={() => post("archive")}>
                  {action.busy ? "Archiving…" : "Archive job"}
                </Button>
              </FormActions>
            </div>
          </SheetContent>
        </Sheet>
      </div>
    );
  }
  const finishedNote = lastActiveHere
    ? `It moves to "Earlier jobs" at ${siteName}, and the site is archived because it's your last active job there. Start a new job at the address and it all comes back.`
    : `It moves to "Earlier jobs" at ${siteName}. You can reopen it any time.`;
  const somethingLeft = !!leftovers?.length;
  // "Mark all done and finish" says what it does: "Ticks the 2 items and cancels the visit on Fri 4 Dec".
  const doneNote = sentence((leftovers ?? []).flatMap((leftover) => leftover.doneNotes));
  // Finishing without marking them: only says something when it changes anything (visits still to come).
  const leaveNotes = (leftovers ?? []).flatMap((leftover) => leftover.leaveNotes);
  return (
    <>
      <Button variant="outline" size="lg" block onClick={startFinishing}>
        <Icon name="done" /> Finish job
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent desktop="dialog" title="Finish this job?" description={somethingLeft ? undefined : finishedNote}>
          <div className="flex flex-col gap-3 px-2 pt-2">
            {leftovers === null ? (
              <p className="px-2 text-sm text-muted-foreground">Checking what's left on the job…</p>
            ) : somethingLeft ? (
              <>
                {/* What's still open, then three ways out (docs/stage-2-projects.md "Finishing with things left"). */}
                <ul className="flex flex-col gap-3 rounded-xl bg-warning/15 px-4 py-3">
                  {leftovers.map((leftover) => (
                    <li key={leftover.key} className="flex gap-3">
                      {leftover.key.startsWith("scheduling") ? (
                        <CalendarDays className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
                      ) : (
                        <ListChecks className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
                      )}
                      <span className="min-w-0">
                        <span className="block font-semibold">{leftover.title}</span>
                        {leftover.detail && <span className="block text-sm text-muted-foreground">{leftover.detail}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
                <Alert variant="error">{action.error}</Alert>
                <div className="flex flex-col gap-2">
                  <Button size="lg" block disabled={action.busy} onClick={() => set("COMPLETED", "done")}>
                    {action.busy ? "Finishing…" : "Mark all done and finish"}
                  </Button>
                  <p className="text-center text-sm text-muted-foreground">{doneNote}</p>
                  <Button variant="outline" size="lg" block className="mt-1" disabled={action.busy} onClick={() => set("COMPLETED", "leave")}>
                    {leaveNotes.length ? "Cancel schedule and mark as completed" : "Finish anyway"}
                  </Button>
                  <p className="text-center text-sm text-muted-foreground">
                    {sentence([...leaveNotes, "leaves the rest as it is"])}
                  </p>
                  <Button variant="ghost" size="lg" block onClick={() => setOpen(false)}>
                    Go back
                  </Button>
                </div>
                <p className="px-2 pb-1 text-xs text-muted-foreground">{finishedNote}</p>
              </>
            ) : (
              <>
                <Alert variant="error">{action.error}</Alert>
                <FormActions>
                  <Button variant="outline" size="lg" onClick={() => setOpen(false)}>Not yet</Button>
                  <Button size="lg" disabled={action.busy} onClick={() => set("COMPLETED")}>
                    {action.busy ? "Finishing…" : "Finish job"}
                  </Button>
                </FormActions>
              </>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

/**
 * Close as not won, for a job whose work hasn't started (New or Quoted), and
 * Open again once it's closed (docs/stage-2-projects.md "Job first, then
 * quote"). A lost quote doesn't close its job by itself.
 */
export function NotWonButton({ jobId, closed }: { jobId: string; closed: boolean }) {
  const [open, setOpen] = useState(false);
  const action = useAction();
  const set = (next: "ACTIVE" | "NOT_WON") =>
    action.run(async () => {
      await api(`/projects/${jobId}/status`, { body: { status: next } });
      window.location.reload();
      return true;
    });

  if (closed) {
    return (
      <div className="flex flex-col gap-2">
        <Button variant="outline" size="lg" block disabled={action.busy} onClick={() => set("ACTIVE")}>
          <Icon name="reopen" /> {action.busy ? "Opening…" : "Open job again"}
        </Button>
        <Alert variant="error">{action.error}</Alert>
      </div>
    );
  }
  return (
    <>
      <Button variant="ghost" size="lg" block onClick={() => setOpen(true)}>
        <Icon name="close" /> Close as not won
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          desktop="dialog"
          title="Close this job as not won?"
          description="For work you didn't get. Photos, notes, plans and quotes are all kept, and you can open the job again any time, or accept a quote for it."
        >
          <div className="flex flex-col gap-3 px-2 pt-2">
            <Alert variant="error">{action.error}</Alert>
            <FormActions>
              <Button variant="outline" size="lg" onClick={() => setOpen(false)}>
                Not now
              </Button>
              <Button size="lg" disabled={action.busy} onClick={() => set("NOT_WON")}>
                {action.busy ? "Closing…" : "Close as not won"}
              </Button>
            </FormActions>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

/** ["ticks the 2 items", "cancels the visit on Fri 4 Dec"] → "Ticks the 2 items and cancels the visit on Fri 4 Dec." */
function sentence(parts: string[]): string {
  const text = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : (parts[0] ?? "");
  return text ? `${text.charAt(0).toUpperCase()}${text.slice(1)}.` : "";
}

/** Copies the job's or site's short link. Links only route; they never grant access. */
export function CopyLink({ codePath, label = "Copy link" }: { codePath: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const action = useAction();
  return (
    <Button
      variant="outline"
      aria-label={label}
      title={label}
      className="size-touch px-0 sm:w-auto sm:px-4"
      disabled={action.busy}
      onClick={() =>
        action.run(async () => {
          const code = await api<string>(codePath);
          const url = `${window.location.origin}/go/${code}`;
          try {
            await navigator.clipboard.writeText(url);
          } catch {
            window.prompt("Copy this link", url);
          }
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
          return true;
        })
      }
    >
      <Icon name={copied ? "check" : "link"} />
      <span className="hidden sm:inline">{copied ? "Copied" : label}</span>
    </Button>
  );
}

/**
 * Copy some text: the phone's clipboard when it allows (https), else the
 * older copy command (Grid opened over plain http on the local network),
 * else show it to copy by hand. Says whether it was copied.
 */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const box = document.createElement("textarea");
    box.value = text;
    box.setAttribute("readonly", "");
    box.style.position = "fixed";
    box.style.opacity = "0";
    document.body.appendChild(box);
    box.select();
    const copied = document.execCommand("copy");
    box.remove();
    if (!copied) window.prompt("Copy this", text);
    return copied;
  }
}

/**
 * The address line in a job's or site's Details: tap it to copy the address
 * (Directions is a quick button). "Copied" shows for two seconds.
 */
export function CopyAddressLine({ address }: { address: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <li>
      <button
        type="button"
        onClick={async () => {
          if (!(await copyText(address))) return;
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2000);
        }}
        className="flex min-h-touch w-full items-center gap-3 rounded-lg px-2.5 py-2.5 text-left hover:bg-hover"
        aria-label={`Address: ${address}. Copy`}
      >
        <Icon name="pin" className="size-5 shrink-0 text-primary" />
        <span className="min-w-0 flex-1 truncate font-medium" title={address}>
          {address}
        </span>
        <span aria-live="polite" className={cn("flex shrink-0 items-center gap-1.5 text-sm", copied ? "text-primary" : "text-muted-foreground")}>
          {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          <span className={cn(!copied && "hidden sm:inline")}>{copied ? "Copied" : "Copy"}</span>
        </span>
      </button>
    </li>
  );
}

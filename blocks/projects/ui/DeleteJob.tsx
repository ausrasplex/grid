"use client";

// Delete Job (docs/stage-2-projects.md "Deleting a job"): for a job set up by
// mistake, with nothing in it, at any status. For Owners. It takes a few steps:
//   1. a separate "Delete this job" section, away from the everyday buttons
//   2. Grid checks the job is empty. If it isn't, it says what's in it and
//      points to Finish and Archive instead: a job with work in it is never
//      deleted
//   3. type the job number (or name) exactly and tick "I understand"; then a
//      short wait before the button works
//   4. it goes to Recently deleted first (Settings › Recently deleted puts it
//      back); the nightly clean-up removes it for good only after that
// The server checks all of it again.

import { useEffect, useState } from "react";
import { Trash2, TriangleAlert } from "lucide-react";
import { Alert, Button, Field, FormActions, Section, Sheet, SheetContent, api, useAction } from "@grid/ui";

interface DeleteCheck {
  word: string;
  /** "3 photos", "1 quote": anything here stops the delete. */
  inside: string[];
  deletedDays: number;
}

/** Seconds the final button waits once everything's filled in: no reflex taps. */
const WAIT = 3;
const tidy = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();

export function DeleteJob({ jobId, jobName, jobNumber }: { jobId: string; jobName: string; jobNumber: string | null }) {
  const [check, setCheck] = useState<DeleteCheck | null>(null);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [understood, setUnderstood] = useState(false);
  const [wait, setWait] = useState(WAIT);
  const action = useAction();
  const loading = useAction();
  const word = check?.word ?? jobNumber ?? jobName;
  const ready = tidy(typed) === tidy(word) && understood;

  // The countdown starts again whenever the confirmation changes.
  useEffect(() => {
    if (!ready) return setWait(WAIT);
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((current) => current - 1), 1000);
    return () => clearTimeout(timer);
  }, [ready, wait]);

  const close = () => {
    setOpen(false);
    setTyped("");
    setUnderstood(false);
  };
  const start = () =>
    void loading.run(async () => {
      setCheck(await api<DeleteCheck>(`/projects/${jobId}/delete-check`));
      setOpen(true);
    });
  const empty = !!check && !check.inside.length;

  return (
    <Section title="Delete this job" description="Only for a job set up by mistake, with nothing in it (draft or voided quotes go with it). A job with work in it is finished and archived instead.">
      <Button variant="outline" size="lg" block className="border-destructive/60 text-destructive hover:bg-destructive/10" disabled={loading.busy} onClick={start}>
        <Trash2 /> {loading.busy ? "Checking…" : "Delete job…"}
      </Button>
      <Alert variant="error">{loading.error}</Alert>

      <Sheet open={open && !!check && !empty} onOpenChange={(isOpen) => !isOpen && close()}>
        <SheetContent desktop="dialog" title="This job can't be deleted" description="Only an empty job can be deleted.">
          <div className="flex flex-col gap-3 px-2 pt-2">
            <div className="flex gap-3 rounded-lg border border-border bg-muted p-3 text-sm">
              <TriangleAlert className="size-5 shrink-0 text-primary" />
              <div className="flex flex-col gap-2">
                <p className="font-semibold">It already has:</p>
                <ul className="list-disc pl-5">
                  {check?.inside.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            </div>
            <p className="text-sm">
              A job with work in it is kept as a record. <strong>Finish</strong> it and <strong>Archive</strong> it to tuck it away and free up space.
            </p>
            <FormActions>
              <Button size="lg" onClick={close}>
                OK
              </Button>
            </FormActions>
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={open && empty} onOpenChange={(isOpen) => !isOpen && close()}>
        <SheetContent desktop="dialog" title={`Delete ${jobNumber ? `${jobNumber} ` : ""}${jobName}?`} description={`Type ${word} to delete this job.`}>
          <form
            className="flex flex-col gap-3 px-2 pt-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (!ready || wait > 0) return;
              void action.run(async () => {
                await api(`/projects/${jobId}/delete`, { body: { confirm: typed } });
                window.location.href = "/jobs";
              });
            }}
          >
            <p className="text-sm">
              It disappears for everyone straight away. An Admin can put it back from <em>Settings › Recently deleted</em> for {check?.deletedDays} days, then it&apos;s removed for good. Its job number is never used again.
            </p>
            <Field label={`Type ${word}`} value={typed} autoComplete="off" autoCapitalize="off" spellCheck={false} onChange={(event) => setTyped(event.target.value)} autoFocus />
            <label className="flex min-h-touch items-start gap-3 text-sm">
              <input type="checkbox" className="mt-0.5 size-5 shrink-0" checked={understood} onChange={(event) => setUnderstood(event.target.checked)} />
              <span>I understand this job is removed for good after {check?.deletedDays} days.</span>
            </label>
            <Alert variant="error">{action.error}</Alert>
            <FormActions>
              <Button type="button" variant="outline" size="lg" onClick={close}>
                Keep the job
              </Button>
              <Button type="submit" size="lg" variant="destructive" disabled={!ready || wait > 0 || action.busy}>
                <Trash2 /> {action.busy ? "Deleting…" : ready && wait > 0 ? `Delete job (${wait})` : "Delete job"}
              </Button>
            </FormActions>
          </form>
        </SheetContent>
      </Sheet>
    </Section>
  );
}

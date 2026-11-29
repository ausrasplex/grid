"use client";

// Settings › Job numbers (docs/stage-2-projects.md "Job numbers"): the prefix
// and starting number new jobs get. Jobs that already have a number keep it.
import { useState } from "react";
import { Alert, Button, Field, FormActions, PageHeader, Section, Stack, api, useAction } from "@grid/ui";
import { nextJobNumberFrom } from "../job-numbers";

export interface JobNumberingJson {
  prefix: string;
  startAt: number;
  nextNumber: string;
}

export function JobNumberSettings({ initial }: { initial: JobNumberingJson }) {
  const [saved, setSaved] = useState(initial);
  const [prefix, setPrefix] = useState(initial.prefix);
  const [startAt, setStartAt] = useState(String(initial.startAt));
  const [justSaved, setJustSaved] = useState(false);
  const action = useAction();

  const startNumber = Number(startAt);
  const startIsValid = Number.isInteger(startNumber) && startNumber >= 1;
  const changed = prefix.trim() !== saved.prefix || startNumber !== saved.startAt;
  // Only a guess until saved: the server also counts numbers already used with a new prefix.
  const example = startIsValid ? nextJobNumberFrom([], { prefix, startAt: startNumber }) : null;

  return (
    <>
      <PageHeader title="Job numbers" subtitle="How new jobs are numbered. Jobs that already have a number keep it." />
      <Stack>
        <Section title="Next job" description="Leave the job number empty on New job and it gets this one.">
          <p className="text-2xl font-semibold tabular-nums">{saved.nextNumber}</p>
        </Section>

        <form
          onSubmit={async (event) => {
            event.preventDefault();
            setJustSaved(false);
            const result = await action.run(() => api<JobNumberingJson>("/projects/numbering", { method: "PUT", body: { prefix: prefix.trim(), startAt: startNumber } }));
            if (result) {
              setSaved(result);
              setPrefix(result.prefix);
              setStartAt(String(result.startAt));
              setJustSaved(true);
            }
          }}
        >
          <Section title="Numbering">
            <div className="flex flex-col gap-4 sm:max-w-md">
              <Field
                label="Prefix"
                hint="Goes in front of the number, e.g. J- or SPK-. Leave it empty for plain numbers."
                autoComplete="off"
                maxLength={10}
                value={prefix}
                onChange={(event) => setPrefix(event.target.value)}
              />
              <Field
                label="Start at"
                hint="The first number. If higher numbers with this prefix are already used, Grid carries on from the highest so there's never a double-up."
                type="number"
                inputMode="numeric"
                min={1}
                value={startAt}
                onChange={(event) => setStartAt(event.target.value)}
              />
              {changed && example && <p className="text-sm text-muted-foreground">New jobs will look like {example}.</p>}
            </div>
          </Section>
          <Alert variant="error">{action.error}</Alert>
          {justSaved && !changed && <Alert variant="success">Saved. The next job will be {saved.nextNumber}.</Alert>}
          <FormActions>
            <Button type="submit" size="lg" disabled={!changed || !startIsValid || action.busy}>
              Save
            </Button>
          </FormActions>
        </form>
      </Stack>
    </>
  );
}

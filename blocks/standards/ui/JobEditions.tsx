"use client";

// Job settings › Standards editions (docs/standards-block.md "A job's
// editions"): which edition of each Standard the job is built to. Its
// reports offer that edition's clauses first. Not set: the Current one.
// Only Standards you have more than one edition of need a choice.
import { useState } from "react";
import { Alert, Section, SelectField, api, useAction } from "@grid/ui";
import type { JobEditionJson } from "../service";

export interface EditionChoice {
  code: string;
  books: { id: string; name: string; title: string; current: boolean }[];
}

export function JobEditions({ jobId, initial, choices }: { jobId: string; initial: JobEditionJson[]; choices: EditionChoice[] }) {
  const [editions, setEditions] = useState(initial);
  const action = useAction();
  const setOf = (code: string) => editions.find((edition) => edition.code.toLowerCase() === code.toLowerCase());
  const shown = choices.filter((choice) => choice.books.length > 1 || setOf(choice.code));
  // Set on the job but the book is gone or no longer shared: still listed, with its copied name.
  const orphans = editions.filter((edition) => edition.missing && !choices.some((choice) => choice.code.toLowerCase() === edition.code.toLowerCase()));

  return (
    <Section title="Standards editions" description="Which edition of each Standard this job is built to. Its reports offer those clauses first. Left as Current, the edition marked Current is used.">
      <div className="flex flex-col gap-4">
        {shown.map((choice) => {
          const current = choice.books.filter((book) => book.current);
          const chosen = setOf(choice.code);
          return (
            <SelectField
              key={choice.code}
              label={choice.code}
              value={chosen?.bookId ?? ""}
              disabled={action.busy}
              onChange={(event) =>
                void action.run(async () => {
                  const saved = await api<{ editions: JobEditionJson[] }>(`/standards/jobs/${jobId}/editions`, { method: "PUT", body: { code: choice.code, bookId: event.target.value || null } });
                  setEditions(saved.editions);
                })
              }
              options={[
                { value: "", label: current.length ? `Current (${current.map((book) => book.name).join(", ")})` : "Current" },
                ...choice.books.map((book) => ({ value: book.id, label: `${book.name}${book.title ? ` ${book.title}` : ""}${book.current ? "" : " · superseded"}` })),
              ]}
            />
          );
        })}
        {orphans.map((edition) => (
          <p key={edition.code} className="text-sm">
            <span className="font-medium">{edition.name}</span> <span className="text-muted-foreground">(set on this job; the book isn't in Grid for you any more)</span>
          </p>
        ))}
        {shown.length === 0 && orphans.length === 0 && <p className="text-sm text-muted-foreground">Once you have more than one edition of a Standard, you can pick which one this job is built to here.</p>}
        <Alert variant="error">{action.error}</Alert>
      </div>
    </Section>
  );
}

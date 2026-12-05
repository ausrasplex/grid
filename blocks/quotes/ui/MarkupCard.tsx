"use client";

// A client's or job's own materials markup (docs/materials-block.md §8): a
// small card on the client's page and on Job settings, for people who see
// costs. Empty means "not set here", so the next place in the business's
// order prices the line.
import { useState } from "react";
import { Alert, Button, Section, api, useAction } from "@grid/ui";

export function MarkupCard({
  title,
  description,
  saveTo,
  initial,
  otherwise,
}: {
  title: string;
  description: string;
  /** The API address that saves it ("/quotes/markups/client/<id>"). */
  saveTo: string;
  initial: number | null;
  /** What's used when it's empty ("Uses your business markup, 25%"). */
  otherwise: string | null;
}) {
  const [text, setText] = useState(initial == null ? "" : String(initial));
  const [saved, setSaved] = useState(initial);
  const [done, setDone] = useState(false);
  const action = useAction();
  const percent = text.trim() === "" ? null : Number(text);
  const bad = text.trim() !== "" && !(Number(text) >= 0);

  const save = async () => {
    const result = await action.run(() => api<{ percent: number | null }>(saveTo, { method: "PUT", body: { percent } }));
    if (!result) return;
    setSaved(result.percent);
    setDone(true);
  };

  return (
    <Section title={title} description={description}>
      <div className="flex flex-col gap-3">
        <div className="flex items-end gap-3">
          <label className="flex flex-col gap-2">
            <span className="text-sm font-semibold">Materials markup %</span>
            <span className="flex items-center gap-1.5">
              <input
                inputMode="decimal"
                placeholder="Not set"
                value={text}
                onChange={(event) => (setText(event.target.value), setDone(false))}
                className="h-touch w-28 rounded-md border border-input bg-background px-3 text-right tabular-nums placeholder:text-muted-foreground/60"
              />
              <span className="text-muted-foreground">%</span>
            </span>
          </label>
          <Button variant="outline" onClick={save} disabled={bad || percent === saved || action.busy}>
            {action.busy ? "Saving…" : "Save"}
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">
          {percent == null ? (otherwise ?? "Not set: the next place in your markup order is used.") : "A line's own, a Kit's or the quote's markup can still go higher or lower."}{" "}
          <a href="/materials/markups" className="font-semibold text-primary">
            Markup order
          </a>
        </p>
        {bad && <Alert variant="error">A markup must be a number, 0 or more.</Alert>}
        <Alert variant="error">{action.error}</Alert>
        {done && (
          <p role="status" className="text-sm text-success">
            Saved. New quotes use it; drafts and sent quotes keep their prices.
          </p>
        )}
      </div>
    </Section>
  );
}

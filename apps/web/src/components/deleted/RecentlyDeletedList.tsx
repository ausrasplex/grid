"use client";

// Settings › Recently deleted (docs/recently-deleted.md): one list per kind
// of thing (Jobs, Quotes, Invoices…), each line with Put back. Put back
// asks the thing's own Block (its restorePath), which checks again that it
// can come back (its client or job isn't deleted too).

import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { Alert, Button, List, Section, api, useAction, whenRemoved } from "@grid/ui";

export interface DeletedItemJson {
  group: string;
  id: string;
  title: string;
  detail: string | null;
  deletedAt: string;
  deletedBy: string | null;
  restorePath: string;
  /** When the nightly clean-up removes it for good. */
  goneForGoodAfter: string;
}

const day = (date: string) => new Date(date).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

export function RecentlyDeletedList({ group, initial }: { group: string; initial: DeletedItemJson[] }) {
  const [rows, setRows] = useState(initial);
  const [done, setDone] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const action = useAction();
  if (!rows.length && !done) return null;

  const putBack = (row: DeletedItemJson) =>
    void action.run(async () => {
      setBusyId(row.id);
      try {
        await api(row.restorePath, { method: "POST", body: {} });
        setRows((current) => current.filter((entry) => entry.id !== row.id));
        setDone(`${row.title} is back where it was.`);
      } finally {
        setBusyId(null);
      }
    });

  return (
    <Section title={group} description={`${rows.length} deleted`} flush>
      <List>
        {rows.map((row) => (
          <li key={row.id} className="flex min-h-touch-lg items-center gap-3 px-4 py-2 sm:px-6">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{row.title}</span>
              {row.detail && <span className="block truncate text-sm text-muted-foreground">{row.detail}</span>}
              <span className="block text-sm text-muted-foreground">
                Deleted {day(row.deletedAt)}
                {row.deletedBy ? ` by ${row.deletedBy}` : ""} · <span className="font-semibold text-foreground">gone for good {whenRemoved(row.goneForGoodAfter)}</span>
              </span>
            </span>
            <Button variant="outline" className="h-touch shrink-0" disabled={action.busy} onClick={() => putBack(row)}>
              <RotateCcw /> {busyId === row.id ? "Putting back…" : "Put back"}
            </Button>
          </li>
        ))}
      </List>
      <div className="px-4 pb-2 sm:px-6">
        <Alert variant="error">{action.error}</Alert>
        {done && <Alert variant="success">{done}</Alert>}
      </div>
    </Section>
  );
}

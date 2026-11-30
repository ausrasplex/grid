"use client";

// The Invoice card at the top of a job (docs/invoices-block.md §1): the
// job's invoices, and New invoice.
import { useState } from "react";
import { Plus, Receipt } from "lucide-react";
import { Alert, Button, List, api, cn, useAction } from "@grid/ui";
import { InvoiceRow } from "./InvoicesList";
import type { InvoiceListJson } from "./shared";

export function JobInvoices({ jobId, initial, canCreate, finished }: { jobId: string; initial: InvoiceListJson; canCreate: boolean; finished: boolean }) {
  const [data] = useState(initial);
  const action = useAction();
  const make = () =>
    void action.run(async () => {
      const result = await api<{ id: string }>("/invoices", { method: "POST", body: { projectId: jobId, fromQuotes: true } });
      window.location.href = `/invoices/${result.id}`;
    });
  const live = data.rows.filter((row) => row.status !== "VOID");

  return (
    <section className="overflow-hidden rounded-xl bg-card" aria-label="Invoices">
      {/* Same 60px row as the other small cards: the 44px button with 8px above and below. */}
      <div className={cn("flex min-h-15 items-center gap-3 px-4 sm:px-5", canCreate ? "py-2" : "py-3")}>
        <Receipt className="size-5 text-primary" />
        <span className="flex-1 font-semibold">Invoices</span>
        {canCreate && (
          <Button size="icon" variant={finished && !live.length ? "default" : "outline"} disabled={action.busy} onClick={make} aria-label={action.busy ? "Making an invoice" : "New invoice"} title="New invoice">
            <Plus />
          </Button>
        )}
      </div>
      {action.error && (
        <div className="px-4 pb-3 sm:px-5">
          <Alert variant="error">{action.error}</Alert>
        </div>
      )}
      {data.rows.length > 0 && (
        <List>
          {data.rows.map((row) => (
            <InvoiceRow key={row.id} row={row} currency={data.currency} locale={data.locale} />
          ))}
        </List>
      )}
    </section>
  );
}

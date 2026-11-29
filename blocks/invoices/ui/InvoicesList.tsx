"use client";

// Invoices list (docs/invoices-block.md §7): Drafts, Waiting, Unpaid,
// Overdue, Paid and All, searchable, one row per invoice.

import { useEffect, useRef, useState } from "react";
import { FileText } from "lucide-react";
import { EmptyState, List, PageHeader, RowChip, SearchInput, Section, Segmented, Stack, api, cn } from "@grid/ui";
import { formatMoney } from "@grid/block-quotes/money";
import { StatusBadge } from "./StatusBadge";
import { dayText, type InvoiceListJson, type InvoiceRowJson } from "./shared";

type Tab = "drafts" | "waiting" | "unpaid" | "overdue" | "paid" | "all";
const TABS: { value: Tab; label: string }[] = [
  { value: "unpaid", label: "Unpaid" },
  { value: "overdue", label: "Overdue" },
  { value: "drafts", label: "Drafts" },
  { value: "waiting", label: "Waiting" },
  { value: "paid", label: "Paid" },
  { value: "all", label: "All" },
];

export function InvoiceRow({ row, currency, locale }: { row: InvoiceRowJson; currency: string; locale: string }) {
  const money = (cents: number) => formatMoney(cents, currency, locale);
  const owing = row.totalCents - row.paidCents;
  return (
    <li>
      <a href={`/invoices/${row.id}`} className="flex min-h-touch-lg items-center gap-3 px-4 py-3 transition-colors hover:bg-muted active:bg-muted sm:px-5">
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="truncate font-semibold">{row.number ? `${row.number} · ${row.title}` : row.title}</span>
            <StatusBadge status={row.status} overdue={row.overdue} />
          </span>
          <span className="mt-0.5 block truncate text-sm text-muted-foreground">
            {[row.clientName, row.jobName && row.jobName !== row.title ? row.jobName : null, row.dueDate && row.status !== "DRAFT" && row.status !== "PAID" && row.status !== "VOID" ? `Due ${dayText(row.dueDate)}` : null]
              .filter(Boolean)
              .join(" · ")}
          </span>
          {(row.copyWaiting || row.externalError) && (
            <span className="mt-1.5 flex flex-wrap gap-1.5">
              <RowChip className="bg-warning/15">{row.copyWaiting ? "Copy waiting for Xero" : "Xero: needs a look"}</RowChip>
            </span>
          )}
        </span>
        <span className="shrink-0 text-right">
          <span className={cn("block font-semibold tabular-nums", row.status === "VOID" && "text-muted-foreground line-through")}>{money(row.totalCents)}</span>
          {row.status === "PART_PAID" && <span className="block text-xs text-muted-foreground tabular-nums">{money(owing)} owing</span>}
        </span>
      </a>
    </li>
  );
}

export function InvoicesList({ initial }: { initial: InvoiceListJson }) {
  const [tab, setTab] = useState<Tab>("unpaid");
  const [query, setQuery] = useState("");
  const [data, setData] = useState(initial);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const timer = setTimeout(async () => {
      const params = new URLSearchParams({ tab });
      if (query.trim()) params.set("q", query.trim());
      const result = await api<InvoiceListJson>(`/invoices?${params}`).catch(() => null);
      if (result) setData(result);
    }, 250);
    return () => clearTimeout(timer);
  }, [tab, query]);

  const owing = data.rows.filter((row) => row.status === "SENT" || row.status === "PART_PAID").reduce((total, row) => total + row.totalCents - row.paidCents, 0);

  return (
    <>
      <PageHeader title="Invoices" meta={(tab === "unpaid" || tab === "overdue") && owing > 0 ? `${formatMoney(owing, data.currency, data.locale)} owing` : undefined} />
      <Stack>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Segmented label="Show" items={TABS} value={tab} onChange={setTab} />
          <SearchInput label="Search invoices" placeholder="Number or job" value={query} onChange={(event) => setQuery(event.target.value)} className="flex-1" />
        </div>
        <Section flush>
          {data.rows.length ? (
            <List>
              {data.rows.map((row) => (
                <InvoiceRow key={row.id} row={row} currency={data.currency} locale={data.locale} />
              ))}
            </List>
          ) : (
            <EmptyState title={tab === "unpaid" ? "Nothing owing" : tab === "drafts" ? "No drafts" : tab === "overdue" ? "Nothing overdue" : "No invoices here"} icon={<FileText />}>
              A draft is made when you mark a job Completed. You can also make one from the job&apos;s page.
            </EmptyState>
          )}
        </Section>
      </Stack>
    </>
  );
}

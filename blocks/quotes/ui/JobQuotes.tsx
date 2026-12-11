"use client";

// The Quote card on a job (docs/stage-2-projects.md "Job first, then
// quote"): the job's quotes, and + for what can be added right now. A job
// has one main quote; its Variations are listed under it
// (docs/quotations-block.md "Variations"). Estimates will show here too once
// they're built.
import { FilePlus2, FileText, FileUp, Plus } from "lucide-react";
import { Alert, Button, DropdownMenu, DropdownMenuContent, DropdownMenuDetail, DropdownMenuItem, DropdownMenuTrigger, List, api, cn, useAction } from "@grid/ui";
import { StatusBadge } from "./StatusBadge";

export interface JobQuoteJson {
  id: string;
  number: string;
  title: string;
  status: string;
  viewed: boolean;
  uploaded: boolean;
  total: string;
  /** A main quote's Variations, V1 first. */
  variations?: JobQuoteJson[];
}

export function JobQuotes({
  jobId,
  quotes,
  canStartMain,
  canCreate,
  variationOf,
}: {
  jobId: string;
  quotes: JobQuoteJson[];
  canStartMain: boolean;
  canCreate: boolean;
  /** The main quote a Variation can be added to (it's gone to the client or been accepted), or null. */
  variationOf: { id: string; number: string } | null;
}) {
  const action = useAction();
  const startVariation = (mainId: string) =>
    action.run(async () => {
      const made = await api<{ id: string }>(`/quotes/${mainId}/variations`, { body: {} });
      window.location.href = `/quotes/${made.id}`;
    });
  // What + offers now. (New Estimate joins it when it's built.)
  const choices: { key: string; href?: string; onSelect?: () => void; icon: React.ReactNode; title: string; detail: string }[] = !canCreate
    ? []
    : canStartMain
      ? [
          { key: "new", href: `/quotes/new/${jobId}`, icon: <FileText />, title: "New quote", detail: "Write it in Grid, with your prices" },
          { key: "upload", href: `/quotes/upload/${jobId}`, icon: <FileUp />, title: "Attach a quote PDF", detail: "One you made outside Grid" },
        ]
      : variationOf
        ? [{ key: "variation", onSelect: () => void startVariation(variationOf.id), icon: <FilePlus2 />, title: "New variation", detail: `Extra or changed work on ${variationOf.number}` }]
        : [];
  const nothingYet = quotes.length === 0;

  return (
    <section className="overflow-hidden rounded-xl bg-card" aria-label="Quote">
      {/* Same 60px row as the other small cards: the 44px button with 8px above and below. */}
      <div className={cn("flex min-h-15 items-center gap-3 px-4 sm:px-5", choices.length ? "py-2" : "py-3")}>
        <FileText className="size-5 text-primary" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Quote</span>
          {nothingYet && <span className="block truncate text-sm text-muted-foreground">No quote yet</span>}
        </span>
        {choices.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              {/* The same outlined + as the Invoices and Visits cards (Dec 2026). */}
              <Button size="icon" variant="outline" aria-label="Add a quote" title="Add a quote">
                <Plus />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="min-w-64">
              {choices.map((choice) =>
                choice.href ? (
                  <DropdownMenuItem key={choice.key} asChild>
                    <a href={choice.href}>
                      {choice.icon}
                      <DropdownMenuDetail title={choice.title} detail={choice.detail} />
                    </a>
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem key={choice.key} disabled={action.busy} onSelect={choice.onSelect}>
                    {choice.icon}
                    <DropdownMenuDetail title={choice.title} detail={choice.detail} />
                  </DropdownMenuItem>
                ),
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {action.error && (
        <div className="px-4 pb-3 sm:px-5">
          <Alert variant="error">{action.error}</Alert>
        </div>
      )}
      {quotes.length > 0 && (
        <List>
          {quotes.flatMap((main) => [main, ...(main.variations ?? []).map((variation) => ({ ...variation, isVariation: true }))]).map((quote) => (
            <li key={quote.id}>
              <a
                href={`/quotes/${quote.id}`}
                className={cn("flex min-h-touch-lg items-center gap-3 px-4 py-3 hover:bg-hover active:bg-hover sm:px-5", "isVariation" in quote && "pl-9 sm:pl-11")}
              >
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="shrink-0 font-semibold">{quote.number}</span>
                    <StatusBadge status={quote.status} viewed={quote.viewed} />
                  </span>
                  <span className="block truncate text-sm text-muted-foreground">{[quote.title, quote.uploaded ? "PDF made outside Grid" : null].filter(Boolean).join(" · ")}</span>
                </span>
                <span className={cn("shrink-0 font-semibold tabular-nums", (quote.status === "VOID" || quote.status === "DECLINED" || quote.status === "WITHDRAWN") && "text-muted-foreground line-through")}>{quote.total}</span>
              </a>
            </li>
          ))}
        </List>
      )}
    </section>
  );
}

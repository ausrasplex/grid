"use client";

// The Quote card on a job (docs/stage-2-projects.md "Job first, then
// quote"): the job's quotes, and + for what can be added right now. A job
// has one main quote; its changes will come as Variations, listed under it,
// and Estimates will show here too once they're built.
import { FileText, FileUp, Plus } from "lucide-react";
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuDetail, DropdownMenuItem, DropdownMenuTrigger, List, cn } from "@grid/ui";
import { StatusBadge } from "./StatusBadge";

export interface JobQuoteJson {
  id: string;
  number: string;
  title: string;
  status: string;
  viewed: boolean;
  uploaded: boolean;
  total: string;
}

export function JobQuotes({ jobId, quotes, canStartMain, canCreate }: { jobId: string; quotes: JobQuoteJson[]; canStartMain: boolean; canCreate: boolean }) {
  // What + offers now. (New Variation and New Estimate join it when they're built.)
  const choices = canCreate && canStartMain ? [
    { key: "new", href: `/quotes/new/${jobId}`, icon: <FileText />, title: "New quote", detail: "Write it in Grid, with your prices" },
    { key: "upload", href: `/quotes/upload/${jobId}`, icon: <FileUp />, title: "Attach a quote PDF", detail: "One you made outside Grid" },
  ] : [];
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
              {/* Nothing quoted yet: + stands out, it's the next step. */}
              <Button size="icon" variant={nothingYet ? "default" : "outline"} aria-label="Add a quote" title="Add a quote">
                <Plus />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="min-w-64">
              {choices.map((choice) => (
                <DropdownMenuItem key={choice.key} asChild>
                  <a href={choice.href}>
                    {choice.icon}
                    <DropdownMenuDetail title={choice.title} detail={choice.detail} />
                  </a>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {quotes.length > 0 && (
        <List>
          {quotes.map((quote) => (
            <li key={quote.id}>
              <a href={`/quotes/${quote.id}`} className="flex min-h-touch-lg items-center gap-3 px-4 py-3 hover:bg-hover active:bg-hover sm:px-5">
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

"use client";

// "Costs have changed" / "Markups have changed" on a draft quote (Materials
// part 5 step 5, docs/materials-block.md §8): a note over the prices with
// Review, where you tick which lines take their material's cost now and
// whether to use the markups as they are now. Update, or Keep as is (the
// note stays hidden until something changes again). Only for people who see
// costs; a draft never changes by itself and a sent quote never changes.
import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Alert, Button, Checkbox, FormActions, Sheet, SheetContent, api, cn, rowLines, useAction } from "@grid/ui";

interface QuoteChangesJson {
  show: boolean;
  costs: { line: number; description: string; oldCostCents: number; newCostCents: number; oldPriceCents: number; newPriceCents: number }[];
  markups: { lines: { line: number; description: string; oldLabel: string | null; newLabel: string | null; oldPriceCents: number; newPriceCents: number }[] } | null;
  fingerprint: string | null;
}

export function QuoteChanges({
  quoteId,
  money,
  beforeChange,
  onUpdated,
}: {
  quoteId: string;
  money: (cents: number) => string;
  /** Saves what's been typed first, so the lines are the ones on the server. */
  beforeChange: () => Promise<void>;
  /** The quote after Update, to show its new prices. */
  onUpdated: () => Promise<void>;
}) {
  const [changes, setChanges] = useState<QuoteChangesJson | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  const [useMarkups, setUseMarkups] = useState(true);
  const action = useAction();

  const load = useCallback(async () => {
    try {
      setChanges(await api<QuoteChangesJson>(`/quotes/${quoteId}/changes`));
    } catch {
      setChanges(null);
    }
  }, [quoteId]);
  useEffect(() => {
    void load();
    // Back from importing a supplier's price list or changing a markup in another tab.
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [load]);

  if (!changes?.show) return null;
  const costCount = changes.costs.length;
  const markupCount = changes.markups?.lines.length ?? 0;
  const heading = [costCount ? `Costs have changed on ${costCount} ${costCount === 1 ? "line" : "lines"}` : null, markupCount ? "Markups have changed" : null].filter(Boolean).join(" · ");
  const direction = (from: number, to: number) => (to > from ? "up" : "down");

  const open = async () => {
    await beforeChange();
    await load();
    setTicked(new Set(changes.costs.map((entry) => entry.line)));
    setUseMarkups(true);
    setReviewing(true);
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-warning/50 bg-warning/10 px-4 py-3">
        <RefreshCw className="size-5 shrink-0 text-warning" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{heading}</span>
          <span className="block text-sm text-muted-foreground">This draft still has the prices it was made with. Review to update them, or keep them.</span>
        </span>
        <Button variant="outline" onClick={() => void open()}>
          Review
        </Button>
      </div>
      {reviewing && (
        <Sheet open onOpenChange={(isOpen) => !isOpen && setReviewing(false)}>
          <SheetContent desktop="dialog" title="Review prices" description="Only this draft changes. Only you see costs and markups.">
            <div className="flex flex-col gap-4 px-2">
              {costCount > 0 && (
                <section className="flex flex-col gap-2">
                  <h3 className="font-semibold">Costs</h3>
                  <ul className={cn("rounded-lg border", rowLines)}>
                    {changes.costs.map((entry) => (
                      <li key={entry.line}>
                        <label className="flex min-h-touch-lg items-start gap-3 px-3 py-2">
                          <Checkbox
                            className="mt-1"
                            checked={ticked.has(entry.line)}
                            onCheckedChange={(checked) =>
                              setTicked((current) => {
                                const next = new Set(current);
                                if (checked === true) next.add(entry.line);
                                else next.delete(entry.line);
                                return next;
                              })
                            }
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">{entry.description}</span>
                            <span className="block text-sm text-muted-foreground tabular-nums">
                              Cost {money(entry.oldCostCents)} → {money(entry.newCostCents)} ({direction(entry.oldCostCents, entry.newCostCents)})
                            </span>
                            <span className="block text-sm tabular-nums">
                              Price {money(entry.oldPriceCents)} → <span className="font-semibold">{money(entry.newPriceCents)}</span>
                            </span>
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {changes.markups && (
                <section className="flex flex-col gap-2">
                  <label className="flex items-start gap-3">
                    <Checkbox className="mt-1" checked={useMarkups} onCheckedChange={(checked) => setUseMarkups(checked === true)} />
                    <span>
                      <span className="block font-semibold">Use the markups as they are now</span>
                      <span className="block text-sm text-muted-foreground">
                        The job&apos;s, client&apos;s, category or business markup (or their order) has changed. {markupCount === 1 ? "1 line" : `${markupCount} lines`} would change:
                      </span>
                    </span>
                  </label>
                  <ul className={cn("rounded-lg border", rowLines, !useMarkups && "opacity-50")}>
                    {changes.markups.lines.map((entry) => (
                      <li key={entry.line} className="px-3 py-2">
                        <span className="block truncate font-medium">{entry.description}</span>
                        <span className="block text-sm text-muted-foreground">
                          {entry.oldLabel ?? "No markup"} → {entry.newLabel ?? "No markup"}
                        </span>
                        <span className="block text-sm tabular-nums">
                          Price {money(entry.oldPriceCents)} → <span className="font-semibold">{money(entry.newPriceCents)}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                  {costCount > 0 && <p className="text-xs text-muted-foreground">Prices above are each change on its own; together they may differ a little.</p>}
                </section>
              )}
              <Alert variant="error">{action.error}</Alert>
              <FormActions>
                <Button
                  variant="ghost"
                  disabled={action.busy}
                  onClick={async () => {
                    const result = await action.run(() => api(`/quotes/${quoteId}/changes/keep`, { body: { fingerprint: changes.fingerprint } }));
                    if (!result) return;
                    setReviewing(false);
                    await load();
                  }}
                >
                  Keep as is
                </Button>
                <Button
                  disabled={action.busy || (!ticked.size && !(changes.markups && useMarkups))}
                  onClick={async () => {
                    const result = await action.run(async () => {
                      await beforeChange();
                      return api(`/quotes/${quoteId}/changes`, { body: { lines: [...ticked], markups: !!changes.markups && useMarkups } });
                    });
                    if (!result) return;
                    setReviewing(false);
                    await onUpdated();
                    await load();
                  }}
                >
                  {action.busy ? "Updating…" : "Update"}
                </Button>
              </FormActions>
            </div>
          </SheetContent>
        </Sheet>
      )}
    </>
  );
}

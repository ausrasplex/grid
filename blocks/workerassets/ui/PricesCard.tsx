"use client";

// Price tracking on a tool's page (Docket's): the shop pages Grid checks
// about once a week, each with its latest price, its lowest and highest,
// and whether the last check worked. Handy for the batteries and blades you
// buy again: you can see when they're on sale. The replacement value can
// follow the cheapest price.
import { useState } from "react";
import { ExternalLink, MoreHorizontal, Pencil, Plus, RefreshCw, Trash2, TrendingDown } from "lucide-react";
import { Alert, Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, Field, Section, Sheet, SheetContent, Switch, api, useAction } from "@grid/ui";
import { money, when } from "./format";
import { Chip } from "./shared";

export interface PriceSourceJson {
  id: string;
  url: string;
  store: string;
  label: string | null;
  selector: string | null;
  latest: number | null;
  latestAt: string | null;
  lastCheckedAt: string | null;
  error: string | null;
  held: number | null;
  low: { price: number; at: string } | null;
  high: { price: number; at: string } | null;
  history: { price: number; inStock: boolean | null; at: string }[];
}

export function PricesCard({ assetId, sources, cheapest, followsPrices }: { assetId: string; sources: PriceSourceJson[]; cheapest: number | null; followsPrices: boolean }) {
  const [editing, setEditing] = useState<PriceSourceJson | "new" | null>(null);
  const [follow, setFollow] = useState(followsPrices);
  const action = useAction();

  return (
    <Section title="Prices" description="Shop pages Grid checks about once a week, so you can see when it's on sale.">
      <div className="flex flex-col gap-3">
        {sources.length === 0 && <p className="text-sm text-muted-foreground">No shops yet. Paste the product page from a shop, like the batteries you buy again.</p>}
        {sources.map((source) => {
          const onSale = source.latest != null && source.high != null && source.latest < source.high.price;
          return (
            <div key={source.id} className="flex items-start gap-3 border-t pt-3 first:border-t-0 first:pt-0">
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex flex-wrap items-baseline gap-2">
                  <a href={source.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-bold hover:underline">
                    {source.store} <ExternalLink className="size-3.5" />
                  </a>
                  <span className="text-lg font-bold">{source.latest != null ? money(source.latest) : "—"}</span>
                  {source.latest != null && source.latest === cheapest && sources.length > 1 && <Chip tone="ok">Cheapest</Chip>}
                  {onSale && (
                    <Chip tone="ok">
                      <TrendingDown aria-hidden /> Down from {money(source.high!.price)}
                    </Chip>
                  )}
                </span>
                <span className="text-xs font-medium text-muted-foreground">
                  {[
                    source.low && source.high && source.low.price !== source.high.price ? `Lowest ${money(source.low.price)} · highest ${money(source.high.price)}` : null,
                    source.lastCheckedAt ? `Checked ${when(source.lastCheckedAt)}` : "Not checked yet",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
                {source.held != null && <span className="text-xs text-muted-foreground">Read {money(source.held)} last time, a big change: checking again tomorrow to be sure.</span>}
                {source.error && <span className="text-sm text-destructive">{source.error}</span>}
              </span>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" aria-label={`Options for ${source.store}`}>
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-48">
                  <DropdownMenuItem disabled={action.busy} onSelect={() => void action.run(async () => (await api(`/workerassets/${assetId}/prices/${source.id}/check`, { method: "POST" }), window.location.reload()))}>
                    <RefreshCw /> Check now
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setEditing(source)}>
                    <Pencil /> Edit
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => {
                      if (!window.confirm(`Stop tracking ${source.store}? Its price history goes too.`)) return;
                      void action.run(async () => (await api(`/workerassets/${assetId}/prices/${source.id}`, { method: "DELETE" }), window.location.reload()));
                    }}
                  >
                    <Trash2 /> Remove
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          );
        })}
        <Button variant="outline" className="self-start" onClick={() => setEditing("new")}>
          <Plus /> Add a shop
        </Button>
        {sources.length > 0 && (
          <label className="flex min-h-touch items-center gap-3">
            <Switch
              checked={follow}
              disabled={action.busy}
              onCheckedChange={(checked) =>
                void action.run(async () => {
                  await api(`/workerassets/${assetId}/sections`, { method: "PUT", body: { replacementFromPrices: checked } });
                  setFollow(checked);
                  window.location.reload();
                })
              }
            />
            <span className="text-sm">Replacement cost follows the cheapest price</span>
          </label>
        )}
        <Alert variant="error">{action.error}</Alert>
      </div>
      {editing && <SourceForm assetId={assetId} source={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </Section>
  );
}

function SourceForm({ assetId, source, onClose }: { assetId: string; source: PriceSourceJson | null; onClose: () => void }) {
  const [url, setUrl] = useState(source?.url ?? "");
  const [label, setLabel] = useState(source?.label ?? "");
  const [selector, setSelector] = useState(source?.selector ?? "");
  const [advanced, setAdvanced] = useState(!!source?.selector);
  const action = useAction();
  const save = () =>
    void action.run(async () => {
      const body = { url, label, selector: advanced ? selector : null };
      await (source ? api(`/workerassets/${assetId}/prices/${source.id}`, { method: "PUT", body }) : api(`/workerassets/${assetId}/prices`, { body }));
      window.location.reload();
    });
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        title={source ? `Edit ${source.store}` : "Add a shop"}
        description={source ? undefined : "Paste the product's page from the shop's website. Grid reads the price now, then about once a week."}
        footer={
          <>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button disabled={action.busy || !url.trim()} onClick={save}>
              {action.busy ? "Checking…" : "Save"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4 px-2">
          <Field label="Product page" inputMode="url" placeholder="https://…" value={url} onChange={(event) => setUrl(event.target.value)} autoFocus={!source} />
          <Field label="Shop name (optional)" placeholder="e.g. Middy's" value={label} onChange={(event) => setLabel(event.target.value)} hint="Leave blank to use the site's name." />
          {advanced ? (
            <Field
              label="CSS selector (optional)"
              placeholder="e.g. .price-now"
              value={selector}
              onChange={(event) => setSelector(event.target.value)}
              hint="Only for a shop where Grid can't find the price itself: the part of the page that holds it."
            />
          ) : (
            <button type="button" className="min-h-touch self-start text-sm font-semibold text-primary" onClick={() => setAdvanced(true)}>
              Grid can&apos;t find the price? Point it at it
            </button>
          )}
          <Alert variant="error">{action.error}</Alert>
        </div>
      </SheetContent>
    </Sheet>
  );
}

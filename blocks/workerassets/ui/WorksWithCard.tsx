"use client";

// Works with on a tool's page (Docket's): your other tools used with this
// one without being part of it, like a battery and every tool it fits, or a
// shared charger. A link shows on both tools.
import { useState } from "react";
import { Link2, Plus, X } from "lucide-react";
import { Alert, Button, SearchInput, Section, Sheet, SheetContent, api, useAction, cn, pickerLines } from "@grid/ui";
import { AssetTile } from "./shared";

export interface LinkedJson {
  id: string;
  number: number;
  name: string;
  categoryIcon: string;
  photoFileId: string | null;
  makeModel: string | null;
}

export function WorksWithCard({ assetId, linked, others }: { assetId: string; linked: LinkedJson[]; others: LinkedJson[] }) {
  const [picking, setPicking] = useState(false);
  const action = useAction();
  return (
    <Section title="Works with" description="Your other tools used with this one, like the batteries it takes or its charger.">
      <div className="flex flex-col">
        {linked.length === 0 && <p className="py-2 text-sm text-muted-foreground">Nothing linked yet.</p>}
        {linked.map((tool) => (
          <div key={tool.id} className="flex items-center gap-3 border-t py-3 first:border-t-0">
            <a href={`/my-assets/${tool.id}`} className="flex min-h-touch min-w-0 flex-1 items-center gap-3">
              <AssetTile icon={tool.categoryIcon} photoFileId={tool.photoFileId} className="size-11" />
              <span className="flex min-w-0 flex-col">
                <span className="truncate font-bold">{tool.name}</span>
                <span className="truncate text-xs font-medium text-muted-foreground">{[`No. ${tool.number}`, tool.makeModel].filter(Boolean).join(" · ")}</span>
              </span>
            </a>
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Unlink ${tool.name}`}
              disabled={action.busy}
              onClick={() => void action.run(async () => (await api(`/workerassets/${assetId}/works-with/${tool.id}`, { method: "DELETE" }), window.location.reload()))}
            >
              <X />
            </Button>
          </div>
        ))}
        {others.length > 0 && (
          <Button variant="outline" className="mt-1 self-start" onClick={() => setPicking(true)}>
            <Plus /> Link a tool
          </Button>
        )}
        <Alert variant="error">{action.error}</Alert>
      </div>
      {picking && <PickSheet assetId={assetId} others={others} onClose={() => setPicking(false)} />}
    </Section>
  );
}

function PickSheet({ assetId, others, onClose }: { assetId: string; others: LinkedJson[]; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const action = useAction();
  const words = query.trim().toLowerCase();
  const shown = words ? others.filter((tool) => [tool.name, tool.makeModel, String(tool.number)].some((value) => value?.toLowerCase().includes(words))) : others;
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent title="Link a tool" description="Pick the tool it's used with.">
        <div className="flex flex-col gap-3 px-2">
          <SearchInput label="Search your tools" placeholder="Name, number, make" value={query} onChange={(event) => setQuery(event.target.value)} />
          <div className={cn("flex flex-col", pickerLines)}>
            {shown.map((tool) => (
              <button
                key={tool.id}
                type="button"
                disabled={action.busy}
                onClick={() => void action.run(async () => (await api(`/workerassets/${assetId}/works-with`, { body: { otherId: tool.id } }), window.location.reload()))}
                className="flex min-h-touch items-center gap-3 px-3 py-2 text-left hover:bg-hover"
              >
                <AssetTile icon={tool.categoryIcon} photoFileId={tool.photoFileId} className="size-10" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-semibold">{tool.name}</span>
                  <span className="truncate text-xs text-muted-foreground">{[`No. ${tool.number}`, tool.makeModel].filter(Boolean).join(" · ")}</span>
                </span>
                <Link2 className="size-4 text-muted-foreground" />
              </button>
            ))}
            {shown.length === 0 && <p className="py-2 text-sm text-muted-foreground">Nothing matches.</p>}
          </div>
          <Alert variant="error">{action.error}</Alert>
        </div>
      </SheetContent>
    </Sheet>
  );
}

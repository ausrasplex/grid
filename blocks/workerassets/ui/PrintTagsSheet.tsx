"use client";

// Print tags for your own tools: the same label paper as Company Assets
// (templates' sticker-layouts.ts), picked by what's on the packet. The PDF
// downloads (a new tab would leave the installed app). The paper picked is
// offered first next time.
import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { Alert, Button, Field, FormActions, SelectField, Sheet, SheetContent, api, useAction } from "@grid/ui";
import { STICKER_LAYOUTS } from "@grid/block-templates/sticker-layouts";
import { download } from "./shared";

export function PrintTagsSheet({ assetIds, onClose }: { assetIds: string[]; onClose: () => void }) {
  const [layout, setLayout] = useState("a4-21");
  const [start, setStart] = useState(1);
  const action = useAction();

  useEffect(() => {
    void api<{ stickerLayout: string }>("/workerassets/settings")
      .then((settings) => setLayout(settings.stickerLayout))
      .catch(() => {});
  }, []);

  const chosen = STICKER_LAYOUTS.find((entry) => entry.id === layout);
  const spaces = chosen ? chosen.columns * chosen.rows : 1;

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent desktop="dialog" title={assetIds.length === 1 ? "Print a tag" : `Print ${assetIds.length} tags`} description="Pick the label paper by what's on its packet. Most brands say which Avery labels they match.">
        <div className="flex flex-col gap-4 px-2">
          <SelectField label="Label paper" value={layout} onChange={(event) => (setLayout(event.target.value), setStart(1))} options={STICKER_LAYOUTS.map((entry) => ({ value: entry.id, label: `${entry.label} (${entry.hint})` }))} />
          {spaces > 1 && (
            <Field
              label="Start at label"
              hint={`For a sheet that's partly used: 1 is the top left, counting across then down (1 to ${spaces}).`}
              inputMode="numeric"
              value={String(start)}
              onChange={(event) => setStart(Math.min(Math.max(Number(event.target.value.replace(/\D/g, "")) || 1, 1), spaces))}
            />
          )}
          <Alert variant="error">{action.error}</Alert>
          <FormActions>
            <Button
              type="button"
              size="lg"
              disabled={action.busy}
              onClick={() =>
                void action.run(async () => {
                  await download(`/api/workerassets/stickers.pdf?${new URLSearchParams({ ids: assetIds.join(","), layout, start: String(start) })}`, assetIds.length === 1 ? "Tool tag.pdf" : "Tool tags.pdf");
                  onClose();
                })
              }
            >
              <Download /> {action.busy ? "Making…" : "Download PDF"}
            </Button>
          </FormActions>
          <p className="text-sm text-muted-foreground">Print at actual size (100%), not &quot;fit to page&quot;.</p>
        </div>
      </SheetContent>
    </Sheet>
  );
}

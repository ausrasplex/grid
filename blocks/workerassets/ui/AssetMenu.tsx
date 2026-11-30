"use client";

// The ⋯ menu beside a tool's name (Docket's item menu): Edit tool, Add part,
// Duplicate, Print tag, New tag (the old sticker stops working), then
// Archive or Put back, and Delete (for one added by mistake).
import { useState } from "react";
import { Archive, Copy, MoreHorizontal, Pencil, Plus, Printer, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import { Alert, Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, Field, Sheet, SheetContent, api, useAction } from "@grid/ui";
import { AssetForm } from "./AssetForm";
import { PartForm } from "./PartsCard";
import { PrintTagsSheet } from "./PrintTagsSheet";
import type { AssetJson } from "./shared";

export function AssetMenu({ asset }: { asset: AssetJson }) {
  const [open, setOpen] = useState<"edit" | "print" | "duplicate" | "part" | null>(null);
  const action = useAction();
  const reload = () => window.location.reload();

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon" aria-label="Tool options" className="shrink-0 bg-card">
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-60">
          <DropdownMenuItem onSelect={() => setOpen("edit")}>
            <Pencil /> Edit tool
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setOpen("part")}>
            <Plus /> Add part
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setOpen("duplicate")}>
            <Copy /> Duplicate
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setOpen("print")}>
            <Printer /> Print tag
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => {
              if (!window.confirm("Make a new tag? The old sticker stops working straight away, so print and stick on the new one.")) return;
              void action.run(async () => (await api(`/workerassets/${asset.id}/new-tag`, { method: "POST" }), reload()));
            }}
          >
            <RefreshCw /> New tag
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={() => {
              if (!asset.archived && !window.confirm(`Archive ${asset.name}? It leaves your list but keeps its history, and its tag still opens it.`)) return;
              void action.run(async () => (await api(`/workerassets/${asset.id}/archived`, { method: "PUT", body: { archived: !asset.archived } }), reload()));
            }}
          >
            {asset.archived ? <RotateCcw /> : <Archive />} {asset.archived ? "Put back on the list" : "Archive"}
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => {
              if (!window.confirm(`Delete Tool No. ${asset.number}, ${asset.name}? Its photos and documents go and its tag stops working. To keep its history, archive it instead.`)) return;
              void action.run(async () => (await api(`/workerassets/${asset.id}`, { method: "DELETE" }), (window.location.href = "/my-assets")));
            }}
          >
            <Trash2 /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {action.error && (
        <div className="fixed inset-x-4 bottom-24 z-50 sm:left-auto sm:w-96">
          <Alert variant="error">{action.error}</Alert>
        </div>
      )}
      {open === "edit" && <AssetForm asset={asset} onClose={() => setOpen(null)} onSaved={reload} />}
      {open === "print" && <PrintTagsSheet assetIds={[asset.id]} onClose={() => setOpen(null)} />}
      {open === "part" && <PartForm assetId={asset.id} part={null} defaultMake={asset.make ?? ""} onClose={() => setOpen(null)} />}
      {open === "duplicate" && <DuplicateSheet asset={asset} onClose={() => setOpen(null)} />}
    </>
  );
}

/**
 * Duplicate (Docket's): more of the same tool. Each copy gets your next
 * number and its own QR tag, with the serial left blank to fill in. Details,
 * parts and routines are copied; manuals, warranties and links are shared.
 */
function DuplicateSheet({ asset, onClose }: { asset: AssetJson; onClose: () => void }) {
  const [copies, setCopies] = useState("1");
  const action = useAction();
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        title="Duplicate tool"
        description={`More of the same ${asset.name}? Each copy gets the next number and its own QR tag. The details, parts and routines are copied, and manuals, warranties and links are shared with this one. Add each copy's serial after.`}
        footer={
          <>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              disabled={action.busy || !Number(copies)}
              onClick={() =>
                void action.run(async () => {
                  await api(`/workerassets/${asset.id}/duplicate`, { body: { copies: Number(copies) } });
                  window.location.href = "/my-assets";
                })
              }
            >
              <Copy /> Make {Number(copies) === 1 ? "a copy" : `${Number(copies) || ""} copies`}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4 px-2">
          <Field label="How many copies?" inputMode="numeric" value={copies} onChange={(event) => setCopies(event.target.value.replace(/\D/g, "").slice(0, 2))} />
          <Alert variant="error">{action.error}</Alert>
        </div>
      </SheetContent>
    </Sheet>
  );
}

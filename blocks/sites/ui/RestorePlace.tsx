"use client";

// Restore on an archived building or level (docs/stage-2-projects.md
// "Archiving and deleting buildings and levels"): back in New job, Covers
// and the pickers.

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Icon, api } from "@grid/ui";

export function RestorePlace({ kind, id, name, onDone }: { kind: "building" | "level"; id: string; name: string; onDone?: () => Promise<unknown> | void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={busy}
      aria-label={`Restore ${name}`}
      onClick={async () => {
        setBusy(true);
        try {
          await api(`/sites/${kind === "building" ? "buildings" : "levels"}/${id}/restore`, { body: {} });
          if (onDone) await onDone();
          else router.refresh();
        } catch (failure) {
          window.alert((failure as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <Icon name="reopen" /> Restore
    </Button>
  );
}

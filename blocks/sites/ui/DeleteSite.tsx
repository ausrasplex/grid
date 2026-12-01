"use client";

// Delete site (docs/recently-deleted.md): Owners and Admins, on Site settings. Only a
// site with nothing using it (no jobs, quotes or gear); the server says
// what's still there. It goes to Recently deleted first.

import { Trash2 } from "lucide-react";
import { Alert, Button, Section, api, useAction } from "@grid/ui";

export function DeleteSite({ siteId, siteName }: { siteId: string; siteName: string }) {
  const action = useAction();
  return (
    <Section title="Delete this site" description="Only a site set up by mistake, with no jobs, quotes or gear on it.">
      <Button
        variant="outline"
        size="lg"
        block
        className="border-destructive/60 text-destructive hover:bg-destructive/10"
        disabled={action.busy}
        onClick={() =>
          void action.run(async () => {
            if (!window.confirm(`Delete ${siteName}? It's hidden from everyone. An Admin can put it back from Settings › Recently deleted until it's removed for good.`)) return;
            await api(`/sites/${siteId}`, { method: "DELETE" });
            window.location.href = "/sites";
          })
        }
      >
        <Trash2 /> {action.busy ? "Deleting…" : "Delete site…"}
      </Button>
      <Alert variant="error">{action.error}</Alert>
    </Section>
  );
}

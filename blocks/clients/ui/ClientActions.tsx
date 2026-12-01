"use client";

// The Change buttons on a client's and a business's page: the form in a
// dialog, then the page reloads with the new details. Removing (Owners,
// clients.manage) goes back to the list. A business page also adds people
// at the business.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Share2, UserPlus } from "lucide-react";
import { ActionButton, Icon, Sheet, SheetContent, api, shareFile } from "@grid/ui";
import { BusinessForm, ClientForm, type BusinessRowJson, type ClientJson } from "./ClientPicker";

/** Share contact: their .vcf, to the phone's Share menu or downloaded. */
export function ShareContact({ client }: { client: ClientJson }) {
  const [busy, setBusy] = useState(false);
  return (
    <ActionButton
      variant="outline"
      icon={<Share2 />}
      label={busy ? "Getting it…" : "Share contact"}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await shareFile(`/api/clients/${client.id}/vcard`, `${client.name}.vcf`);
        } catch (failure) {
          window.alert(failure instanceof Error ? failure.message : String(failure));
        } finally {
          setBusy(false);
        }
      }}
    />
  );
}

export function ClientActions({ client, canRemove }: { client: ClientJson; canRemove: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <ActionButton variant="outline" icon={<Icon name="edit" />} label="Change" onClick={() => setOpen(true)} />
      <Sheet open={open} onOpenChange={(next) => (setOpen(next), setError(null))}>
        <SheetContent desktop="dialog" title={client.name}>
          {/* Why it can't be deleted: "Smith Electrical still has 2 jobs…" */}
          {error && <p className="px-2 pb-2 text-sm text-destructive">{error}</p>}
          <ClientForm
            initial={client}
            onSaved={() => {
              setOpen(false);
              router.refresh();
            }}
            onDelete={
              canRemove
                ? async () => {
                    if (!window.confirm(`Delete ${client.name}? Only a client with no jobs, quotes or invoices can be deleted. An Admin can put them back from Settings › Recently deleted.`)) return;
                    try {
                      await api(`/clients/${client.id}`, { method: "DELETE" });
                      window.location.href = "/clients";
                    } catch (failure) {
                      setError(failure instanceof Error ? failure.message : String(failure));
                    }
                  }
                : undefined
            }
          />
        </SheetContent>
      </Sheet>
    </>
  );
}

export function BusinessActions({ business, canEdit, canRemove, canAdd }: { business: BusinessRowJson; canEdit: boolean; canRemove: boolean; canAdd: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState<"change" | "person" | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      {canAdd && (
        <ActionButton variant="outline" icon={<UserPlus />} label="Add a person" onClick={() => setOpen("person")} />
      )}
      {canEdit && (
        <ActionButton variant="outline" icon={<Icon name="edit" />} label="Change" onClick={() => setOpen("change")} />
      )}
      <Sheet open={!!open} onOpenChange={(next) => !next && (setOpen(null), setError(null))}>
        <SheetContent desktop="dialog" title={open === "person" ? `New person at ${business.name}` : business.name}>
          {open === "person" ? (
            <ClientForm
              initial={{ businessId: business.id, business }}
              onSaved={() => {
                setOpen(null);
                router.refresh();
              }}
            />
          ) : (
            <>
              {error && <p className="px-2 pb-2 text-sm text-destructive">{error}</p>}
              <BusinessForm
                initial={business}
                onSaved={() => {
                  setOpen(null);
                  router.refresh();
                }}
                onDelete={
                  canRemove
                    ? async () => {
                        if (!window.confirm(`Delete ${business.name}? An Admin can put it back from Settings › Recently deleted.`)) return;
                        try {
                          await api(`/clients/businesses/${business.id}`, { method: "DELETE" });
                          window.location.href = "/clients";
                        } catch (failure) {
                          setError(failure instanceof Error ? failure.message : String(failure));
                        }
                      }
                    : undefined
                }
              />
            </>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}

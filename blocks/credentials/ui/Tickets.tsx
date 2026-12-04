"use client";

// Wallet: your tickets & licences, your own, with card photos and expiry dates.
// Expired and expiring ones come first. Tap one for its photos and details.
// Each ticket shows as a card, like a bank app: the photo of its front
// (fitted to the card shape when it's added), else Grid's drawn card filled
// in from what's typed (card-faces.ts picks which drawing).

import { useRef, useState } from "react";
import { Camera, Link2, Plus, Trash2 } from "lucide-react";
import { ActionButton, Alert, Badge, Button, buttonVariants, EmptyState, Field, FormActions, PageHeader, Section, SelectField, Sheet, SheetContent, Stack, api, cn, useAction } from "@grid/ui";
import { suggestedIssuer } from "../card-faces";
import { TICKET_TYPES, expiryWords, ticketStatus, todayHere, type TicketStatus } from "../types";
import { CardCropper } from "./CardCropper";
import { WalletCard } from "./WalletCard";

export interface TicketJson {
  id: string;
  type: string;
  title: string;
  name: string;
  number: string | null;
  issuer: string | null;
  issuedOn: string | null;
  expiresOn: string | null;
  frontFileId: string | null;
  backFileId: string | null;
  notes: string | null;
  status: TicketStatus;
  daysLeft: number | null;
}

const BADGE: Record<TicketStatus, { label: string; variant: "success" | "warning" | "destructive" | "outline" }> = {
  current: { label: "Current", variant: "success" },
  soon: { label: "Expiring soon", variant: "warning" },
  expired: { label: "Expired", variant: "destructive" },
  "no-expiry": { label: "No expiry", variant: "outline" },
};

const longDate = (value: string | null) => (value ? new Date(`${value}T00:00:00`).toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" }) : null);
const photoUrl = (fileId: string, variant: "thumb" | "display" | "original" = "display") => `/api/files/${fileId}?v=${variant}`;

/** Sends a photo to /api/files as your own file (?for=me: kept with you, not on a business); returns its id. */
async function uploadPhoto(file: File): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  const response = await fetch("/api/files?for=me", { method: "POST", body: form, credentials: "same-origin" });
  const body = (await response.json().catch(() => null)) as { id?: string; error?: { message?: string } } | null;
  if (!response.ok || !body?.id) throw new Error(body?.error?.message ?? "Couldn't upload the photo");
  return body.id;
}

export function Tickets({ initial, holder }: { initial: TicketJson[]; holder: string }) {
  const [tickets, setTickets] = useState(initial);
  const [open, setOpen] = useState<TicketJson | null>(null);
  const [editing, setEditing] = useState<TicketJson | "new" | null>(null);
  const expired = tickets.filter((ticket) => ticket.status === "expired").length;
  const soon = tickets.filter((ticket) => ticket.status === "soon").length;

  return (
    <>
      <PageHeader
        title="Wallet"
        meta={tickets.length ? [`${tickets.length} saved`, expired ? `${expired} expired` : null, soon ? `${soon} expiring soon` : null].filter(Boolean).join(" · ") : undefined}
        subtitle="Your tickets, licences and cards. Yours, not the business's: only you can see them, unless you share a link. Grid emails you before one runs out."
        actions={
          <>
            {tickets.length > 0 && (
              <a href="/wallet/share" className={cn(buttonVariants({ variant: "outline" }), "size-touch px-0 sm:w-auto sm:px-4")} aria-label="Share">
                <Link2 /> <span className="hidden sm:inline">Share</span>
              </a>
            )}
            <ActionButton icon={<Plus />} label="Add" onClick={() => setEditing("new")} />
          </>
        }
      />
      <Stack>
        {tickets.length === 0 ? (
          <Section flush>
            <EmptyState title="No tickets yet">Add your White Card, licence, EWP and the rest, with a photo of each card, so they&apos;re always on your phone.</EmptyState>
          </Section>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {tickets.map((ticket) => (
              <li key={ticket.id} className="min-w-0">
                <button type="button" onClick={() => setOpen(ticket)} className="flex w-full items-center gap-3 rounded-xl bg-card p-3 text-left hover:bg-hover sm:p-4">
                  <span className="w-24 shrink-0 sm:w-28">
                    <WalletCard ticket={ticket} holder={holder} small className="[&_svg]:drop-shadow-none" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{ticket.title}</span>
                    {ticket.name && ticket.type !== "other" && <span className="block truncate text-sm">{ticket.name}</span>}
                    <span className={cn("block text-sm", ticket.status === "expired" ? "text-destructive" : "text-muted-foreground")}>{expiryWords(ticket.daysLeft)}</span>
                  </span>
                  <Badge variant={BADGE[ticket.status].variant}>{BADGE[ticket.status].label}</Badge>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Stack>

      {open && (
        <TicketSheet
          ticket={open}
          holder={holder}
          onClose={() => setOpen(null)}
          onEdit={() => (setEditing(open), setOpen(null))}
          onDeleted={(next) => (setTickets(next), setOpen(null))}
        />
      )}
      {editing && (
        <TicketForm
          ticket={editing === "new" ? null : editing}
          holder={holder}
          onClose={() => setEditing(null)}
          onSaved={(next) => (setTickets(next), setEditing(null))}
        />
      )}
    </>
  );
}

/** One ticket: its card large (tap to turn it over), and its details. */
function TicketSheet({ ticket, holder, onClose, onEdit, onDeleted }: { ticket: TicketJson; holder: string; onClose: () => void; onEdit: () => void; onDeleted: (tickets: TicketJson[]) => void }) {
  const action = useAction();
  const rows: [string, string | null][] = [
    ["Number", ticket.number],
    ["Issued by", ticket.issuer],
    ["Issued", longDate(ticket.issuedOn)],
    ["Expires", ticket.expiresOn ? `${longDate(ticket.expiresOn)} (${expiryWords(ticket.daysLeft).toLowerCase()})` : "Doesn't expire"],
    ["Notes", ticket.notes],
  ];
  return (
    <Sheet open onOpenChange={(value) => !value && onClose()}>
      <SheetContent title={ticket.title} description={ticket.type !== "other" && ticket.name ? ticket.name : undefined}>
        <div className="flex flex-col gap-4 px-2">
          <WalletCard ticket={ticket} holder={holder} className="mx-auto w-full max-w-md" />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <Badge variant={BADGE[ticket.status].variant}>{BADGE[ticket.status].label}</Badge>
            {[ticket.frontFileId, ticket.backFileId].map((fileId, index) =>
              fileId ? (
                <a key={fileId} href={photoUrl(fileId, "original")} target="_blank" rel="noreferrer" className="inline-flex min-h-touch items-center text-sm font-medium text-primary underline-offset-4 hover:underline">
                  {index === 0 ? "Front photo, full size" : "Back photo, full size"}
                </a>
              ) : null,
            )}
          </div>
          <dl className="divide-y rounded-lg bg-muted/40">
            {rows
              .filter(([, value]) => value)
              .map(([label, value]) => (
                <div key={label} className="flex gap-3 px-3 py-2.5">
                  <dt className="w-24 shrink-0 text-sm text-muted-foreground">{label}</dt>
                  <dd className="min-w-0 flex-1 break-words whitespace-pre-wrap">{value}</dd>
                </div>
              ))}
          </dl>
          <Alert variant="error">{action.error}</Alert>
          <FormActions>
            <Button
              variant="ghost"
              className="text-destructive sm:mr-auto"
              disabled={action.busy}
              onClick={async () => {
                if (!window.confirm(`Delete ${ticket.title} and its photos?`)) return;
                const next = await action.run(() => api<TicketJson[]>(`/credentials/${ticket.id}`, { method: "DELETE" }));
                if (next) onDeleted(next);
              }}
            >
              <Trash2 /> Delete
            </Button>
            <Button size="lg" onClick={onEdit}>
              Change or renew
            </Button>
          </FormActions>
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** Add or change a ticket (renewing = a new expiry date and photo). */
function TicketForm({ ticket, holder, onClose, onSaved }: { ticket: TicketJson | null; holder: string; onClose: () => void; onSaved: (tickets: TicketJson[]) => void }) {
  const [type, setType] = useState(ticket?.type ?? "white-card");
  const [name, setName] = useState(ticket?.name ?? "");
  const [number, setNumber] = useState(ticket?.number ?? "");
  const [issuer, setIssuer] = useState(ticket?.issuer ?? "");
  const [issuedOn, setIssuedOn] = useState(ticket?.issuedOn ?? "");
  const [noExpiry, setNoExpiry] = useState(ticket ? !ticket.expiresOn : false);
  const [expiresOn, setExpiresOn] = useState(ticket?.expiresOn ?? "");
  const [notes, setNotes] = useState(ticket?.notes ?? "");
  const [front, setFront] = useState<string | null>(ticket?.frontFileId ?? null);
  const [back, setBack] = useState<string | null>(ticket?.backFileId ?? null);
  const [uploading, setUploading] = useState<"front" | "back" | null>(null);
  const action = useAction();
  const hint = TICKET_TYPES.find((candidate) => candidate.id === type)?.issuerHint;
  // The card as it's being filled in: the front photo, else Grid's drawn card.
  const previewExpiry = noExpiry ? null : expiresOn || null;

  return (
    <Sheet open onOpenChange={(value) => !value && onClose()}>
      <SheetContent title={ticket ? `Change ${ticket.title}` : "Add a ticket or licence"}>
        <form
          className="flex flex-col gap-4 px-2"
          onSubmit={async (event) => {
            event.preventDefault();
            const body = {
              type,
              name: name.trim(),
              number: number.trim() || null,
              issuer: issuer.trim() || null,
              issuedOn: issuedOn || null,
              expiresOn: noExpiry ? null : expiresOn || null,
              frontFileId: front,
              backFileId: back,
              notes: notes.trim() || null,
            };
            const next = await action.run(() => (ticket ? api<TicketJson[]>(`/credentials/${ticket.id}`, { method: "PUT", body }) : api<TicketJson[]>("/credentials", { body })));
            if (next) onSaved(next);
          }}
        >
          <WalletCard
            ticket={{
              type,
              title: type === "other" ? name.trim() || "Ticket" : (TICKET_TYPES.find((option) => option.id === type)?.name ?? "Ticket"),
              name,
              issuer: issuer.trim() || null,
              number: number.trim() || null,
              issuedOn: issuedOn || null,
              expiresOn: previewExpiry,
              status: ticketStatus(previewExpiry, todayHere(Intl.DateTimeFormat().resolvedOptions().timeZone)).status,
              frontFileId: front,
              backFileId: back,
            }}
            holder={holder}
            className="mx-auto w-full max-w-sm"
          />
          <SelectField label="What is it?" value={type} onChange={(event) => setType(event.target.value)} options={TICKET_TYPES.map((option) => ({ value: option.id, label: option.name }))} />
          <Field
            label={type === "other" ? "Name" : "Class or details (optional)"}
            placeholder={type === "other" ? "e.g. Forklift licence" : type === "electrical-licence" ? "e.g. A-grade" : undefined}
            value={name}
            onChange={(event) => setName(event.target.value)}
            required={type === "other"}
          />
          <div className="grid grid-cols-2 gap-3">
            <PhotoButton label="Front of card" fileId={front} busy={uploading === "front"} onUploading={(busy) => setUploading(busy ? "front" : null)} onChange={setFront} onError={action.setError} />
            <PhotoButton label="Back of card" fileId={back} busy={uploading === "back"} onUploading={(busy) => setUploading(busy ? "back" : null)} onChange={setBack} onError={action.setError} />
          </div>
          <Field label="Number" autoComplete="off" value={number} onChange={(event) => setNumber(event.target.value)} hint="Stored encrypted." />
          <div className="flex flex-col gap-2">
            <Field label="Issued by" placeholder={hint} value={issuer} onChange={(event) => setIssuer(event.target.value)} />
            {!issuer.trim() && suggestedIssuer(type) && (
              <button type="button" className="min-h-touch self-start rounded-full bg-muted px-4 text-sm font-medium hover:bg-hover" onClick={() => setIssuer(suggestedIssuer(type)!)}>
                {suggestedIssuer(type)}
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Issued" type="date" value={issuedOn} onChange={(event) => setIssuedOn(event.target.value)} />
            <Field label="Expires" type="date" value={noExpiry ? "" : expiresOn} disabled={noExpiry} onChange={(event) => setExpiresOn(event.target.value)} required={!noExpiry} />
          </div>
          <label className="flex min-h-touch items-center gap-3">
            <input type="checkbox" className="size-5 accent-[var(--color-primary)]" checked={noExpiry} onChange={(event) => setNoExpiry(event.target.checked)} />
            It doesn&apos;t expire
          </label>
          <label className="flex flex-col gap-2 text-sm font-medium lg:max-w-2xl">
            Notes
            <textarea rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} className="w-full rounded-md border border-input bg-background px-3 py-2 text-base font-normal" />
          </label>
          <Alert variant="error">{action.error}</Alert>
          <FormActions>
            <Button type="button" variant="outline" size="lg" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="lg" disabled={action.busy || !!uploading}>
              {action.busy ? "Saving…" : "Save"}
            </Button>
          </FormActions>
        </form>
      </SheetContent>
    </Sheet>
  );
}

/** A photo of one side of the card: take one (or pick one) on the phone. */
function PhotoButton({
  label,
  fileId,
  busy,
  onUploading,
  onChange,
  onError,
}: {
  label: string;
  fileId: string | null;
  busy: boolean;
  onUploading: (busy: boolean) => void;
  onChange: (fileId: string | null) => void;
  onError: (message: string | null) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  // A photo just taken or picked, waiting to be fitted to the card.
  const [toFit, setToFit] = useState<File | null>(null);
  const upload = async (file: File) => {
    setToFit(null);
    onUploading(true);
    onError(null);
    try {
      onChange(await uploadPhoto(file));
    } catch (failure) {
      onError((failure as Error).message);
    } finally {
      onUploading(false);
    }
  };
  return (
    <div className="flex flex-col gap-1.5">
      {toFit && <CardCropper file={toFit} label={label} onDone={upload} onWholePhoto={() => upload(toFit)} onCancel={() => setToFit(null)} />}
      <input
        ref={picker}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) setToFit(file);
        }}
      />
      <button
        type="button"
        onClick={() => picker.current?.click()}
        className="flex aspect-[1.6] w-full items-center justify-center overflow-hidden rounded-lg border-2 border-dashed border-input bg-muted/40 hover:bg-hover"
        aria-label={fileId ? `Change ${label.toLowerCase()}` : `Add ${label.toLowerCase()}`}
      >
        {busy ? (
          <span className="text-sm text-muted-foreground">Uploading…</span>
        ) : fileId ? (
          <img src={photoUrl(fileId, "thumb")} alt="" className="size-full object-cover" />
        ) : (
          <span className="flex flex-col items-center gap-1 text-sm text-muted-foreground">
            <Camera className="size-6" />
            {label}
          </span>
        )}
      </button>
      {fileId && !busy && (
        <button type="button" className="self-start text-xs text-muted-foreground underline" onClick={() => onChange(null)}>
          Remove photo
        </button>
      )}
    </div>
  );
}

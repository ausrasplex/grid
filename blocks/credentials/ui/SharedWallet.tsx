// A Wallet link (/w/<token>): whose tickets they are, how long the link
// works, and each chosen ticket as it is now, with its card photos.
// Expired ones are marked Expired. Download buttons only show when the
// link allows downloads. Nothing to change, so no browser code.

import { Download, IdCard } from "lucide-react";
import { Badge, cn } from "@grid/ui";
import { expiryWords, type TicketStatus } from "../types";

export interface SharedTicketJson {
  id: string;
  title: string;
  details: string | null;
  number: string | null;
  issuer: string | null;
  issuedOn: string | null;
  expiresOn: string | null;
  status: TicketStatus;
  daysLeft: number | null;
  photos: { fileId: string; side: "front" | "back" }[];
}

export interface SharedWalletJson {
  token: string;
  locked: false;
  person: string;
  name: string;
  allowDownload: boolean;
  expiresAt: string;
  tickets: SharedTicketJson[];
}

const BADGE: Record<TicketStatus, { label: string; variant: "success" | "warning" | "destructive" | "outline" }> = {
  current: { label: "Current", variant: "success" },
  soon: { label: "Expiring soon", variant: "warning" },
  expired: { label: "Expired", variant: "destructive" },
  "no-expiry": { label: "No expiry", variant: "outline" },
};

const longDate = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" });
const linkEnds = (value: string) =>
  new Date(value).toLocaleString("en-AU", { day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: process.env.TZ || "Australia/Melbourne" });

function Ticket({ ticket, base, allowDownload }: { ticket: SharedTicketJson; base: string; allowDownload: boolean }) {
  const rows: [string, string | null][] = [
    ["Number", ticket.number],
    ["Issued by", ticket.issuer],
    ["Issued", ticket.issuedOn ? longDate(ticket.issuedOn) : null],
    ["Expires", ticket.expiresOn ? longDate(ticket.expiresOn) : "Doesn't expire"],
  ];
  return (
    <li className="flex flex-col gap-3 rounded-xl bg-card p-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold leading-tight">{ticket.title}</h2>
          {ticket.details && <p className="text-sm">{ticket.details}</p>}
          <p className={cn("text-sm", ticket.status === "expired" ? "text-destructive" : "text-muted-foreground")}>{expiryWords(ticket.daysLeft)}</p>
        </div>
        <Badge variant={BADGE[ticket.status].variant} className="shrink-0">{BADGE[ticket.status].label}</Badge>
      </div>
      {ticket.photos.length > 0 && (
        <div className="grid grid-cols-2 gap-2">
          {ticket.photos.map((photo) => (
            <figure key={photo.fileId} className="flex flex-col gap-1.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`${base}/photo/${photo.fileId}?v=view`}
                alt={`${photo.side === "front" ? "Front" : "Back"} of the ${ticket.title} card`}
                className="aspect-[1.6] w-full rounded-lg bg-muted object-cover"
                loading="lazy"
              />
              <figcaption className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                {photo.side === "front" ? "Front" : "Back"}
                {allowDownload && (
                  <a href={`${base}/photo/${photo.fileId}?v=download`} download className="inline-flex min-h-touch items-center gap-1 font-semibold text-primary">
                    <Download className="size-4" /> Download
                  </a>
                )}
              </figcaption>
            </figure>
          ))}
        </div>
      )}
      <dl className="divide-y rounded-lg bg-muted/40">
        {rows
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label} className="flex gap-3 px-3 py-2.5">
              <dt className="w-24 shrink-0 text-sm text-muted-foreground">{label}</dt>
              <dd className="min-w-0 flex-1 break-words">{value}</dd>
            </div>
          ))}
      </dl>
    </li>
  );
}

export function SharedWallet({ view }: { view: SharedWalletJson }) {
  const base = `/api/public/credentials/w/${view.token}`;
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-5 px-4 py-6 sm:py-10">
      <header className="flex items-start gap-3">
        <IdCard aria-hidden className="mt-1 size-7 shrink-0 text-primary" />
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight">{view.person}&apos;s tickets &amp; licences</h1>
          <p className="text-muted-foreground">Shared for {view.name}</p>
          <p className="text-sm text-muted-foreground">This link works until {linkEnds(view.expiresAt)}.</p>
        </div>
      </header>
      {view.tickets.length === 0 ? (
        <p className="text-muted-foreground">Nothing on this link any more.</p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {view.tickets.map((ticket) => (
            <Ticket key={ticket.id} ticket={ticket} base={base} allowDownload={view.allowDownload} />
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">Shared from Grid. Only the person who sent this link can change what&apos;s on it.</p>
    </main>
  );
}

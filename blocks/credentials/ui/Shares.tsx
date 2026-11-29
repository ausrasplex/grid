"use client";

// Wallet › Share (/wallet/share): private links to some of your tickets and
// licences, for someone without Grid (a builder's induction, a head
// contractor's compliance check). Make a link (pick the tickets, how long it
// works, whether photos can be downloaded), copy or share it, see when it was
// opened, and turn it off.

import { useState } from "react";
import { Check, ChevronLeft, Copy, Link2, Plus, Share2 } from "lucide-react";
import { ActionButton, Alert, Badge, Button, Checkbox, EmptyState, Field, FormActions, PageHeader, Section, Segmented, Sheet, SheetContent, Stack, Switch, api, cn, useAction } from "@grid/ui";
import { expiryWords } from "../types";
import type { TicketJson } from "./Tickets";

export interface ShareJson {
  id: string;
  name: string;
  link: string;
  tickets: { id: string; title: string }[];
  allowDownload: boolean;
  expiresAt: string;
  state: "on" | "ended" | "off";
  createdAt: string;
  lastOpenedAt: string | null;
  openCount: number;
  openings: string[];
}

const fullLink = (link: string) => `${window.location.origin}${link}`;
const longDate = (value: string) => new Date(value).toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" });
const dateAndTime = (value: string) => new Date(value).toLocaleString("en-AU", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
/** Today as "YYYY-MM-DD" on this device, for the date picker's lowest day. */
const todayOnDevice = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

const LENGTHS = { "1": "24 hours", "7": "7 days", "30": "30 days", custom: "Pick a day" } as const;
type Length = keyof typeof LENGTHS;

function openedWords(share: ShareJson) {
  if (!share.lastOpenedAt) return "Not opened yet";
  return `Opened ${share.openCount} time${share.openCount === 1 ? "" : "s"}, last ${dateAndTime(share.lastOpenedAt)}`;
}

function CopyButton({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="outline"
      onClick={async () => {
        await navigator.clipboard.writeText(fullLink(link)).catch(() => undefined);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
    >
      {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy link"}
    </Button>
  );
}

/** The phone's Share menu (text, email…), where there is one. */
function ShareButton({ share }: { share: ShareJson }) {
  if (typeof navigator === "undefined" || !navigator.share) return null;
  return (
    <Button
      variant="outline"
      onClick={() => void navigator.share({ title: "My tickets & licences", text: `My tickets & licences (works until ${longDate(share.expiresAt)})`, url: fullLink(share.link) }).catch(() => undefined)}
    >
      <Share2 /> Share
    </Button>
  );
}

export function Shares({ tickets, initial }: { tickets: TicketJson[]; initial: ShareJson[] }) {
  const [shares, setShares] = useState(initial);
  const [making, setMaking] = useState(false);
  const [justMade, setJustMade] = useState<string | null>(null);
  const action = useAction();
  const reload = async () => setShares(await api<ShareJson[]>("/credentials/shares"));
  const working = shares.filter((share) => share.state === "on");
  const ended = shares.filter((share) => share.state !== "on");

  return (
    <>
      <a href="/wallet" className="mb-2 inline-flex min-h-touch items-center gap-1 text-sm font-semibold text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" /> Wallet
      </a>
      <PageHeader
        title="Share links"
        meta={working.length ? `${working.length} working` : undefined}
        subtitle="A private link to the tickets you pick, for someone without Grid, like a builder checking tickets before an induction. It stops working when it runs out or you turn it off."
        actions={tickets.length ? <ActionButton icon={<Plus />} label="New link" onClick={() => setMaking(true)} /> : undefined}
      />
      <Stack>
        {tickets.length === 0 ? (
          <Section flush>
            <EmptyState title="Nothing to share yet">Add your tickets and licences to your Wallet first, then make a link to the ones someone needs to see.</EmptyState>
          </Section>
        ) : working.length === 0 ? (
          <Section flush>
            <EmptyState title="No links working" action={<Button onClick={() => setMaking(true)}><Link2 /> Make a link</Button>}>
              Pick which tickets to share and how long the link works.
            </EmptyState>
          </Section>
        ) : (
          <ul className="grid gap-3 lg:grid-cols-2">
            {working.map((share) => (
              <ShareCard key={share.id} share={share} highlighted={share.id === justMade} busy={action.busy} onTurnOff={() => void action.run(async () => (await api(`/credentials/shares/${share.id}`, { method: "DELETE" }), await reload()))} />
            ))}
          </ul>
        )}
        <Alert variant="error">{action.error}</Alert>
        {ended.length > 0 && (
          <details className="rounded-xl bg-card">
            <summary className="flex min-h-touch cursor-pointer items-center px-4 font-semibold">Ended and turned off ({ended.length})</summary>
            <ul className="grid gap-3 p-3 pt-0 lg:grid-cols-2">
              {ended.map((share) => (
                <ShareCard key={share.id} share={share} />
              ))}
            </ul>
          </details>
        )}
      </Stack>
      {making && (
        <NewShareSheet
          tickets={tickets}
          onClose={() => setMaking(false)}
          onMade={async (id) => {
            setMaking(false);
            setJustMade(id);
            await reload();
          }}
        />
      )}
    </>
  );
}

function ShareCard({ share, highlighted = false, busy = false, onTurnOff }: { share: ShareJson; highlighted?: boolean; busy?: boolean; onTurnOff?: () => void }) {
  const isWorking = share.state === "on";
  return (
    <li className={cn("flex flex-col gap-3 rounded-xl bg-card p-4", !isWorking && "bg-muted/40 text-muted-foreground", highlighted && "ring-2 ring-primary")}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold leading-tight text-foreground">{share.name}</h2>
          <p className="text-sm text-muted-foreground">
            {isWorking ? `Works until ${dateAndTime(share.expiresAt)}` : share.state === "off" ? "Turned off" : `Ran out ${longDate(share.expiresAt)}`}
            {" · "}
            {share.allowDownload ? "Photos can be downloaded" : "View only"}
          </p>
        </div>
        {isWorking ? <Badge variant="success">Working</Badge> : <Badge variant="outline">{share.state === "off" ? "Off" : "Ended"}</Badge>}
      </div>
      <p className="text-sm">{share.tickets.length ? share.tickets.map((ticket) => ticket.title).join(", ") : "No tickets left on it"}</p>
      {isWorking && <p className="break-all rounded-lg bg-muted p-3 font-mono text-sm">{fullLink(share.link)}</p>}
      {share.openings.length > 0 ? (
        <details>
          <summary className="flex min-h-touch cursor-pointer items-center text-sm text-muted-foreground">{openedWords(share)}</summary>
          <ul className="flex flex-col gap-1 pb-1 text-sm">
            {share.openings.map((openedAt) => (
              <li key={openedAt}>{dateAndTime(openedAt)}</li>
            ))}
            {share.openCount > share.openings.length && <li className="text-muted-foreground">and {share.openCount - share.openings.length} earlier</li>}
          </ul>
        </details>
      ) : (
        <p className="text-sm text-muted-foreground">{openedWords(share)}</p>
      )}
      {isWorking && onTurnOff && (
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <CopyButton link={share.link} />
          <ShareButton share={share} />
          <Button
            variant="ghost"
            className="text-destructive sm:ml-auto"
            disabled={busy}
            onClick={() => {
              if (window.confirm(`Turn off the link for ${share.name}? It stops working straight away. You can make a new one any time.`)) onTurnOff();
            }}
          >
            Turn off
          </Button>
        </div>
      )}
    </li>
  );
}

function NewShareSheet({ tickets, onClose, onMade }: { tickets: TicketJson[]; onClose: () => void; onMade: (id: string) => Promise<void> }) {
  const [name, setName] = useState("");
  const [chosenIds, setChosenIds] = useState<string[]>([]);
  const [length, setLength] = useState<Length>("7");
  const [endsOn, setEndsOn] = useState("");
  const [allowDownload, setAllowDownload] = useState(false);
  const action = useAction();
  const toggle = (id: string, checked: boolean) => setChosenIds((current) => (checked ? [...current, id] : current.filter((entry) => entry !== id)));
  // Keep the Wallet's order, whatever order they were ticked in.
  const orderedIds = tickets.filter((ticket) => chosenIds.includes(ticket.id)).map((ticket) => ticket.id);

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent desktop="dialog" title="New share link" description="Only the tickets you pick are on it. It always shows them as they are now, so a renewed licence shows the new card.">
        <form
          className="flex flex-col gap-4 px-2"
          onSubmit={(event) => {
            event.preventDefault();
            void action.run(async () => {
              const made = await api<{ id: string }>("/credentials/shares", {
                body: { name: name.trim(), credentialIds: orderedIds, allowDownload, days: length === "custom" ? null : Number(length), endsOn: length === "custom" ? endsOn : null },
              });
              await onMade(made.id);
            });
          }}
        >
          <Field label="Who it's for" placeholder="e.g. Smith Builders induction" value={name} onChange={(event) => setName(event.target.value)} required autoFocus />

          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 flex w-full items-center justify-between text-sm font-medium">
              Tickets and licences
              <button
                type="button"
                className="min-h-touch px-2 text-sm font-semibold text-primary"
                onClick={() => setChosenIds(chosenIds.length === tickets.length ? [] : tickets.map((ticket) => ticket.id))}
              >
                {chosenIds.length === tickets.length ? "Untick all" : "Tick all"}
              </button>
            </legend>
            <ul className="divide-y rounded-lg bg-muted/40">
              {tickets.map((ticket) => (
                <li key={ticket.id}>
                  <label className="flex min-h-touch cursor-pointer items-center gap-3 px-3 py-2">
                    <Checkbox checked={chosenIds.includes(ticket.id)} onCheckedChange={(checked) => toggle(ticket.id, checked === true)} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{ticket.title}</span>
                      <span className={cn("block text-sm", ticket.status === "expired" ? "text-destructive" : "text-muted-foreground")}>
                        {ticket.status === "expired" ? "Expired: shown marked Expired" : expiryWords(ticket.daysLeft)}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>

          <div className="flex flex-col gap-2">
            <Segmented label="Works for" value={length} onChange={setLength} items={(Object.keys(LENGTHS) as Length[]).map((value) => ({ value, label: LENGTHS[value] }))} />
            {length === "custom" && (
              <Field label="Works until the end of" type="date" min={todayOnDevice()} value={endsOn} onChange={(event) => setEndsOn(event.target.value)} required />
            )}
          </div>

          <label className="flex min-h-touch items-center justify-between gap-3">
            <span>
              <span className="block font-medium">Allow downloads</span>
              <span className="block text-sm text-muted-foreground">
                {allowDownload ? "They can save the card photos as files." : "They can look at the card photos but there's no Download button."} A screenshot can&apos;t be stopped either way.
              </span>
            </span>
            <Switch checked={allowDownload} onCheckedChange={setAllowDownload} aria-label="Allow downloads" />
          </label>

          <Alert variant="error">{action.error}</Alert>
          <FormActions>
            <Button type="button" variant="outline" size="lg" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="lg" disabled={action.busy || !orderedIds.length || !name.trim() || (length === "custom" && !endsOn)}>
              <Link2 /> {action.busy ? "Making…" : "Make the link"}
            </Button>
          </FormActions>
        </form>
      </SheetContent>
    </Sheet>
  );
}

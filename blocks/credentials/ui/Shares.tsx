"use client";

// Wallet › Share (/wallet/share): private links to some of your tickets and
// licences, for someone without Grid (a builder's induction, a head
// contractor's compliance check). Make a link (pick the tickets, how long it
// works, whether photos can be downloaded, an optional PIN), copy, share or
// show it as a QR code, change it, see when it was opened, and turn it off.

import { useEffect, useState } from "react";
import { Check, ChevronLeft, Copy, Link2, LockKeyhole, Pencil, Plus, QrCode, Share2 } from "lucide-react";
import { ActionButton, Alert, Badge, Button, Checkbox, EmptyState, Field, FormActions, PageHeader, Section, Segmented, Sheet, SheetContent, Stack, Switch, api, cn, useAction } from "@grid/ui";
import { expiryWords } from "../types";
import type { TicketJson } from "./Tickets";

export interface ShareJson {
  id: string;
  name: string;
  link: string;
  tickets: { id: string; title: string }[];
  allowDownload: boolean;
  hasPin: boolean;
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

const LENGTHS = { "1": "24 hours", "7": "7 days", "30": "30 days", custom: "Pick a day" } as const;
type Length = keyof typeof LENGTHS | "keep";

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
  const [editing, setEditing] = useState<ShareJson | null>(null);
  const [showingQr, setShowingQr] = useState<ShareJson | null>(null);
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
          <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {working.map((share) => (
              <ShareCard
                key={share.id}
                share={share}
                highlighted={share.id === justMade}
                busy={action.busy}
                onEdit={() => setEditing(share)}
                onShowQr={() => setShowingQr(share)}
                onTurnOff={() => void action.run(async () => (await api(`/credentials/shares/${share.id}`, { method: "DELETE" }), await reload()))}
              />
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
            <div className="flex justify-end p-3 pt-0">
              <Button
                variant="ghost"
                className="text-destructive"
                disabled={action.busy}
                onClick={() => {
                  if (!window.confirm(`Clear ${ended.length} ended link${ended.length === 1 ? "" : "s"}? They go for good, with the record of when they were opened.`)) return;
                  void action.run(async () => (await api("/credentials/shares/clear-ended", { body: {} }), await reload()));
                }}
              >
                Clear ended links
              </Button>
            </div>
          </details>
        )}
      </Stack>
      {(making || editing) && (
        <ShareSheet
          tickets={tickets}
          share={editing}
          onClose={() => (setMaking(false), setEditing(null))}
          onSaved={async (id) => {
            setMaking(false);
            setEditing(null);
            setJustMade(id);
            await reload();
          }}
        />
      )}
      {showingQr && <QrSheet share={showingQr} onClose={() => setShowingQr(null)} />}
    </>
  );
}

function ShareCard({
  share,
  highlighted = false,
  busy = false,
  onEdit,
  onShowQr,
  onTurnOff,
}: {
  share: ShareJson;
  highlighted?: boolean;
  busy?: boolean;
  onEdit?: () => void;
  onShowQr?: () => void;
  onTurnOff?: () => void;
}) {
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
            {share.hasPin && " · PIN"}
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
          <Button variant="outline" onClick={onShowQr}>
            <QrCode /> QR code
          </Button>
          <Button variant="outline" onClick={onEdit}>
            <Pencil /> Change
          </Button>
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

/** Today's date plus a number of days, as "YYYY-MM-DD" on this device. */
function dayFromToday(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** Make a new link, or change a working one (share). */
function ShareSheet({ tickets, share, onClose, onSaved }: { tickets: TicketJson[]; share: ShareJson | null; onClose: () => void; onSaved: (id: string) => Promise<void> }) {
  const [name, setName] = useState(share?.name ?? "");
  // Tickets deleted from the Wallet since aren't offered again.
  const [chosenIds, setChosenIds] = useState<string[]>(share ? share.tickets.map((ticket) => ticket.id) : []);
  const [length, setLength] = useState<Length>(share ? "keep" : "7");
  const [endsOn, setEndsOn] = useState("");
  const [allowDownload, setAllowDownload] = useState(share?.allowDownload ?? false);
  // PIN: "keep" (changing, leave it), "none", or "set" with the numbers typed.
  const [pinChoice, setPinChoice] = useState<"keep" | "none" | "set">(share?.hasPin ? "keep" : "none");
  const [pin, setPin] = useState("");
  const action = useAction();
  const toggle = (id: string, checked: boolean) => setChosenIds((current) => (checked ? [...current, id] : current.filter((entry) => entry !== id)));
  // Keep the Wallet's order, whatever order they were ticked in.
  const orderedIds = tickets.filter((ticket) => chosenIds.includes(ticket.id)).map((ticket) => ticket.id);
  const lengthChoices = (share ? (["keep", "1", "7", "30", "custom"] as Length[]) : (Object.keys(LENGTHS) as Length[])).map((value) => ({
    value,
    label: value === "keep" ? "Keep" : LENGTHS[value],
  }));
  const pinReady = pinChoice !== "set" || /^\d{4,6}$/.test(pin);

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        desktop="dialog"
        title={share ? `Change the link for ${share.name}` : "New share link"}
        description={share ? "It keeps the same address, so nobody needs a new link." : "Only the tickets you pick are on it. It always shows them as they are now, so a renewed licence shows the new card."}
      >
        <form
          className="flex flex-col gap-4 px-2"
          onSubmit={(event) => {
            event.preventDefault();
            void action.run(async () => {
              const body = {
                name: name.trim(),
                credentialIds: orderedIds,
                allowDownload,
                days: length === "keep" || length === "custom" ? null : Number(length),
                endsOn: length === "custom" ? endsOn : null,
                ...(pinChoice === "keep" ? {} : { pin: pinChoice === "set" ? pin : null }),
              };
              const saved = share
                ? await api<{ id: string }>(`/credentials/shares/${share.id}`, { method: "PUT", body })
                : await api<{ id: string }>("/credentials/shares", { body });
              await onSaved(saved.id);
            });
          }}
        >
          <Field label="Who it's for" placeholder="e.g. Smith Builders induction" value={name} onChange={(event) => setName(event.target.value)} required autoFocus={!share} />

          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 flex w-full items-center justify-between text-sm font-medium">
              Tickets and licences
              <button
                type="button"
                className="min-h-touch px-2 text-sm font-semibold text-primary"
                onClick={() => setChosenIds(orderedIds.length === tickets.length ? [] : tickets.map((ticket) => ticket.id))}
              >
                {orderedIds.length === tickets.length ? "Untick all" : "Tick all"}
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
            <Segmented label="Works for" value={length} onChange={setLength} items={lengthChoices} />
            <p className="text-sm text-muted-foreground">
              {length === "keep" && share
                ? `Until ${dateAndTime(share.expiresAt)}`
                : length === "custom"
                  ? "Until 11:59 pm on the day you pick."
                  : `Until ${new Date(Date.now() + Number(length) * 86_400_000).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}${share ? ", from now" : ""}`}
            </p>
            {length === "custom" && <Field label="Works until the end of" type="date" min={dayFromToday(0)} value={endsOn} onChange={(event) => setEndsOn(event.target.value)} required />}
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

          <div className="flex flex-col gap-2">
            <label className="flex min-h-touch items-center justify-between gap-3">
              <span>
                <span className="block font-medium">PIN</span>
                <span className="block text-sm text-muted-foreground">Nothing shows until it&apos;s typed in. Send it separately from the link, e.g. read it out or text it on its own.</span>
              </span>
              <Switch
                checked={pinChoice !== "none"}
                onCheckedChange={(checked) => (setPinChoice(checked ? (share?.hasPin ? "keep" : "set") : "none"), setPin(""))}
                aria-label="PIN"
              />
            </label>
            {pinChoice === "keep" && (
              <div className="flex items-center justify-between gap-3 rounded-lg bg-muted/40 px-3 py-2 text-sm">
                <span className="flex items-center gap-2">
                  <LockKeyhole className="size-4" /> The link has a PIN.
                </span>
                <Button type="button" variant="ghost" onClick={() => setPinChoice("set")}>
                  New PIN
                </Button>
              </div>
            )}
            {pinChoice === "set" && (
              <Field
                label={share?.hasPin ? "New PIN" : "PIN"}
                inputMode="numeric"
                autoComplete="off"
                maxLength={6}
                value={pin}
                onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))}
                hint={share?.hasPin ? "4 to 6 numbers. Anyone who opened it before types the new one." : "4 to 6 numbers. 5 wrong tries locks the link for 15 minutes."}
                required
              />
            )}
          </div>

          <Alert variant="error">{action.error}</Alert>
          <FormActions>
            <Button type="button" variant="outline" size="lg" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="lg" disabled={action.busy || !orderedIds.length || !name.trim() || (length === "custom" && !endsOn) || !pinReady}>
              {share ? <Check /> : <Link2 />} {action.busy ? "Saving…" : share ? "Save" : "Make the link"}
            </Button>
          </FormActions>
        </form>
      </SheetContent>
    </Sheet>
  );
}

/** The link as a QR code, big on the screen, to show someone on site. */
function QrSheet({ share, onClose }: { share: ShareJson; onClose: () => void }) {
  const [svg, setSvg] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    void import("qrcode")
      .then(({ toString }) => toString(fullLink(share.link), { type: "svg", margin: 2, errorCorrectionLevel: "M" }))
      .then((drawn) => !cancelled && setSvg(drawn))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [share.link]);
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent desktop="dialog" title={share.name} description={`Scan with a phone camera to open the link.${share.hasPin ? " They'll still need the PIN." : ""}`}>
        <div className="flex flex-col items-center gap-3 px-2 pb-2">
          {/* The QR stays black on white whatever the theme, so every camera reads it. */}
          <div className="paper w-full max-w-xs rounded-xl p-3">
            {svg ? <div className="aspect-square w-full [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: svg }} /> : <div className="aspect-square w-full" />}
          </div>
          <p className="text-sm text-muted-foreground">Works until {dateAndTime(share.expiresAt)}</p>
        </div>
      </SheetContent>
    </Sheet>
  );
}

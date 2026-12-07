"use client";

// The invoice's Attachments card (docs/invoices-block.md §3d). On a draft:
// Attach… opens everything the job has (grouped by where it comes from,
// with ticks and search) and the list can be put in order or trimmed. Once
// approved: the copies that went, and the files link with Copy, Turn off,
// New link and what the client has done with it.

import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Check, Copy, FileText, Image as ImageIcon, Link2, MapPinOff, Paperclip, RefreshCw, X } from "lucide-react";
import { Alert, Badge, Button, Checkbox, SearchInput, Section, Sheet, SheetContent, api, cn, describeDevice, formatBytes, useAction } from "@grid/ui";
import type { InvoiceJson } from "./shared";

/** One thing the job offers (GET /api/invoices/:id/attachable). */
interface AttachableJson {
  blockId: string;
  itemId: string;
  group: string;
  title: string;
  detail: string | null;
  kind: "image" | "pdf" | "file";
  thumbUrl: string | null;
  size: number | null;
  at: string;
}

type AttachmentJson = InvoiceJson["attachments"][number];
const keyOf = (item: { blockId: string; itemId: string }) => `${item.blockId}|${item.itemId}`;
const when = (value: string) => new Date(value).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

function Thumb({ kind, url }: { kind: string; url: string | null }) {
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="" loading="lazy" className="size-12 shrink-0 rounded-md bg-muted object-cover" />;
  }
  const Glyph = kind === "image" ? ImageIcon : FileText;
  return (
    <span className="flex size-12 shrink-0 items-center justify-center rounded-md bg-muted">
      <Glyph aria-hidden className="size-5 text-muted-foreground" />
    </span>
  );
}

/** Ticking what goes: everything the job has, by group, newest first. */
function AttachPicker({ open, onOpenChange, items, loading, error, chosen, onDone, busy }: { open: boolean; onOpenChange: (open: boolean) => void; items: AttachableJson[]; loading: boolean; error: string | null; chosen: Set<string>; onDone: (picked: Set<string>) => void; busy: boolean }) {
  const [picked, setPicked] = useState(chosen);
  const [search, setSearch] = useState("");
  useEffect(() => {
    if (open) {
      setPicked(new Set(chosen));
      setSearch("");
    }
  }, [open, chosen]);
  const groups = useMemo(() => {
    const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matching = items.filter((item) => words.every((word) => `${item.title} ${item.detail ?? ""} ${item.group}`.toLowerCase().includes(word)));
    const byGroup = new Map<string, AttachableJson[]>();
    for (const item of matching) byGroup.set(item.group, [...(byGroup.get(item.group) ?? []), item]);
    return [...byGroup.entries()];
  }, [items, search]);
  const toggle = (key: string) =>
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title="Attach from the job"
        description="Photos, documents and quotes on this job. They go to the client as a private link in the invoice email."
        footer={
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button className="flex-1" disabled={busy || loading} onClick={() => onDone(picked)}>
              {busy ? "Saving…" : `Done (${picked.size})`}
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <SearchInput label="Search what's on the job" placeholder="Search" value={search} onChange={(event) => setSearch(event.target.value)} />
          <Alert variant="error">{error}</Alert>
          {loading && <p className="text-sm text-muted-foreground">Looking at the job…</p>}
          {!loading && !items.length && !error && <p className="text-sm text-muted-foreground">This job has no photos, documents or sent quotes yet.</p>}
          {!loading && items.length > 0 && !groups.length && <p className="text-sm text-muted-foreground">Nothing matches that.</p>}
          {groups.map(([group, rows]) => {
            const allPicked = rows.every((row) => picked.has(keyOf(row)));
            return (
              <section key={group} className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-muted-foreground">
                    {group} ({rows.length})
                  </h3>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setPicked((current) => {
                        const next = new Set(current);
                        for (const row of rows) {
                          if (allPicked) next.delete(keyOf(row));
                          else next.add(keyOf(row));
                        }
                        return next;
                      })
                    }
                  >
                    {allPicked ? "Untick all" : "Tick all"}
                  </Button>
                </div>
                <ul className="flex flex-col">
                  {rows.map((row) => {
                    const key = keyOf(row);
                    return (
                      <li key={key}>
                        <label className={cn("flex min-h-touch cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5", picked.has(key) && "bg-muted")}>
                          <Checkbox checked={picked.has(key)} onCheckedChange={() => toggle(key)} aria-label={row.title} />
                          <Thumb kind={row.kind} url={row.thumbUrl} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">{row.title}</span>
                            <span className="block truncate text-sm text-muted-foreground">{[row.detail, row.size != null ? formatBytes(row.size) : null].filter(Boolean).join(" · ")}</span>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** The files link once approved: the address, whether it works, and what the client has done. */
function FilesLinkBox({ invoice, canSend, onChange }: { invoice: InvoiceJson; canSend: boolean; onChange: (invoice: InvoiceJson) => void }) {
  const link = invoice.filesLink;
  const action = useAction();
  const [copied, setCopied] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const sentCount = invoice.attachments.filter((attachment) => attachment.fileId).length;
  if (!canSend || !sentCount || invoice.status === "VOID") return null;

  const makeNew = () =>
    void action.run(async () => {
      if (link && !window.confirm("Make a new link? The one the client has stops working. Use Send again to email them the new one.")) return;
      onChange(await api<InvoiceJson>(`/invoices/${invoice.id}/files-link/new`, { method: "POST", body: {} }));
    });

  if (!link) {
    return (
      <div className="flex flex-col gap-2 rounded-lg bg-muted p-3">
        <p className="text-sm text-muted-foreground">No files link is working. Make one, then use Send again to email it to the client.</p>
        <Alert variant="error">{action.error}</Alert>
        <Button variant="outline" className="self-start" disabled={action.busy} onClick={makeNew}>
          <Link2 /> New link
        </Button>
      </div>
    );
  }
  const events = showAll ? link.events : link.events.slice(0, 5);
  return (
    <div className="flex flex-col gap-3 rounded-lg bg-muted p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Link2 aria-hidden className="size-4 text-muted-foreground" />
        <span className="font-medium">Files link</span>
        <Badge variant={link.working ? "success" : "outline"}>{link.working ? "Working" : "Stopped"}</Badge>
        {link.endsAt && link.working && <span className="text-sm text-muted-foreground">until {new Date(link.endsAt).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}</span>}
      </div>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded bg-card px-2 py-2 text-sm">{link.url}</code>
        <Button
          variant="outline"
          aria-label="Copy link"
          onClick={async () => {
            await navigator.clipboard.writeText(link.url).catch(() => undefined);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
        >
          {copied ? <Check /> : <Copy />} <span className="hidden sm:inline">{copied ? "Copied" : "Copy"}</span>
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        {link.openCount ? `Opened ${link.openCount} time${link.openCount === 1 ? "" : "s"}, last ${when(link.lastOpenedAt!)}.` : "Not opened yet."} Codes go to {link.recipients.join(", ") || "nobody yet"}.
      </p>
      {link.events.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm">
          {events.map((event) => (
            <li key={event.id} className="flex flex-wrap justify-between gap-x-3">
              <span>
                {event.what}
                {event.note ? <span className="text-muted-foreground"> · {event.note}</span> : null}
              </span>
              <span className="text-muted-foreground">
                {when(event.at)}
                {event.ip ? ` · ${event.ip}` : ""}
                {event.device ? ` · ${describeDevice(event.device)}` : ""}
              </span>
            </li>
          ))}
          {link.events.length > 5 && (
            <li>
              <Button variant="ghost" size="sm" onClick={() => setShowAll(!showAll)}>
                {showAll ? "Show fewer" : `Show all ${link.events.length}`}
              </Button>
            </li>
          )}
        </ul>
      )}
      <Alert variant="error">{action.error}</Alert>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={action.busy}
          onClick={() =>
            void action.run(async () => {
              if (!window.confirm("Turn the files link off? It stops working straight away. You can make a new one later.")) return;
              onChange(await api<InvoiceJson>(`/invoices/${invoice.id}/files-link/off`, { method: "POST", body: {} }));
            })
          }
        >
          <X /> Turn off link
        </Button>
        <Button variant="outline" disabled={action.busy} onClick={makeNew}>
          <RefreshCw /> New link
        </Button>
      </div>
    </div>
  );
}

export function InvoiceAttachments({ invoice, editable, canSend, onChange }: { invoice: InvoiceJson; editable: boolean; canSend: boolean; onChange: (invoice: InvoiceJson) => void }) {
  const draft = invoice.status === "DRAFT";
  const [attachments, setAttachments] = useState<AttachmentJson[]>(invoice.attachments);
  useEffect(() => setAttachments(invoice.attachments), [invoice.attachments]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [offered, setOffered] = useState<AttachableJson[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const save = useAction();

  // What the job has: for the picker, and the thumbnails on a draft's list.
  const loadOffered = async () => {
    setLoadError(null);
    try {
      setOffered(await api<AttachableJson[]>(`/invoices/${invoice.id}/attachable`));
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Couldn't look at the job");
      setOffered([]);
    }
  };
  useEffect(() => {
    if (editable && invoice.attachments.length && !offered) void loadOffered();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editable]);
  const offeredByKey = useMemo(() => new Map((offered ?? []).map((item) => [keyOf(item), item])), [offered]);

  const saveList = (next: { blockId: string; itemId: string }[]) =>
    save.run(async () => {
      const saved = await api<AttachmentJson[]>(`/invoices/${invoice.id}/attachments`, { method: "PUT", body: { items: next.map(({ blockId, itemId }) => ({ blockId, itemId })) } });
      setAttachments(saved);
      onChange({ ...invoice, attachments: saved });
      return true;
    });

  const move = (index: number, by: -1 | 1) => {
    const next = [...attachments];
    const [row] = next.splice(index, 1);
    next.splice(index + by, 0, row!);
    setAttachments(next);
    void saveList(next);
  };

  if (!invoice.job && !attachments.length) return null;
  if (!editable && !attachments.length) return null;

  const chosen = new Set(attachments.map(keyOf));
  const sent = attachments.filter((attachment) => attachment.fileId);
  const thumbFor = (attachment: AttachmentJson) =>
    attachment.fileId && attachment.kind === "image" ? `/api/files/${attachment.fileId}?v=thumb` : (offeredByKey.get(keyOf(attachment))?.thumbUrl ?? null);

  return (
    <Section
      title="Attachments"
      description={draft ? "Photos, documents and quotes from the job. The client gets them through a private link in the invoice email, opened with a code we email to them." : undefined}
      actions={
        editable && invoice.job ? (
          <Button
            variant="outline"
            onClick={() => {
              setPickerOpen(true);
              void loadOffered();
            }}
          >
            <Paperclip /> Attach…
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3">
        {editable && !attachments.length && <p className="text-sm text-muted-foreground">Nothing attached. The invoice email goes with just the PDF.</p>}
        <Alert variant="error">{save.error}</Alert>
        {attachments.length > 0 && (
          <ul className="flex flex-col gap-1">
            {attachments.map((attachment, index) => (
              <li key={attachment.id} className={cn("flex items-center gap-3 rounded-lg py-1", attachment.missing && "opacity-60")}>
                <Thumb kind={attachment.kind} url={thumbFor(attachment)} />
                <span className="min-w-0 flex-1">
                  {attachment.fileId ? (
                    <a href={`/api/files/${attachment.fileId}?v=original&download=1`} className="block truncate font-medium underline-offset-4 hover:underline">
                      {attachment.title}
                    </a>
                  ) : (
                    <span className="block truncate font-medium">{attachment.title}</span>
                  )}
                  <span className="block truncate text-sm text-muted-foreground">
                    {attachment.missing
                      ? "Not sent: it was gone from the job when the invoice was approved"
                      : // The picture already says it's a photo: the group only for files.
                        [attachment.kind === "image" ? null : attachment.group, attachment.detail, attachment.size != null ? formatBytes(attachment.size) : null].filter(Boolean).join(" · ")}
                  </span>
                </span>
                {attachment.locationRemoved && (
                  <span title="Location taken out" className="shrink-0 text-muted-foreground">
                    <MapPinOff aria-label="Location taken out" className="size-4" />
                  </span>
                )}
                {editable && (
                  <span className="flex shrink-0 items-center">
                    <Button variant="ghost" className="size-touch px-0" aria-label={`Move ${attachment.title} up`} disabled={index === 0 || save.busy} onClick={() => move(index, -1)}>
                      <ArrowUp />
                    </Button>
                    <Button variant="ghost" className="size-touch px-0" aria-label={`Move ${attachment.title} down`} disabled={index === attachments.length - 1 || save.busy} onClick={() => move(index, 1)}>
                      <ArrowDown />
                    </Button>
                    <Button variant="ghost" className="size-touch px-0" aria-label={`Take ${attachment.title} off`} disabled={save.busy} onClick={() => void saveList(attachments.filter((other) => other.id !== attachment.id))}>
                      <X />
                    </Button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
        {draft && attachments.length > 0 && (
          <p className="text-sm text-muted-foreground">
            {attachments.length} to go. They&apos;re copied as they are when you approve, so later changes on the job don&apos;t change them.
            {invoice.removePhotoLocation ? " Photos have their location taken out (Settings › Invoicing)." : ""}
          </p>
        )}
        {!draft && sent.length > 0 && <FilesLinkBox invoice={invoice} canSend={canSend} onChange={onChange} />}
      </div>

      {editable && (
        <AttachPicker
          open={pickerOpen}
          onOpenChange={setPickerOpen}
          items={offered ?? []}
          loading={offered === null}
          error={loadError ?? save.error}
          chosen={chosen}
          busy={save.busy}
          onDone={(picked) => {
            // What's still ticked keeps its place; new ones go on the end, in the picker's order.
            const kept = attachments.filter((attachment) => picked.has(keyOf(attachment)));
            const added = (offered ?? []).filter((item) => picked.has(keyOf(item)) && !chosen.has(keyOf(item)));
            void saveList([...kept, ...added]).then((saved) => saved && setPickerOpen(false));
          }}
        />
      )}
    </Section>
  );
}

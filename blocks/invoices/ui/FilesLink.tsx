"use client";

// The files link, /i/<token> (docs/invoices-block.md §3d): what the client
// sees. Before the code: the business, the invoice number and Send me a code,
// which only goes to an address the invoice was emailed to (picked from a
// list, never typed). After: the invoice, its photos in a grid that open
// full size, other files, a download for each original and Download all.

import { useState } from "react";
import { ChevronLeft, ChevronRight, Download, FileText, LockKeyhole, Mail, X } from "lucide-react";
import { Alert, Button, Checkbox, Field, cn, formatBytes } from "@grid/ui";

export interface LockedFilesJson {
  locked: true;
  token: string;
  business: { name: string; hasLogo: boolean };
  number: string | null;
  recipients: string[];
}

export interface OpenFilesJson {
  locked: false;
  token: string;
  business: { name: string; hasLogo: boolean };
  invoice: { number: string | null; documentTitle: string; title: string; issueDate: string; dueDate: string | null; total: string; owing: string | null; paid: boolean; siteAddress: string | null };
  attachments: { id: string; name: string; group: string; title: string; detail: string | null; kind: string; size: number | null; width: number | null; height: number | null }[];
  endsAt: string | null;
}

const apiBase = (token: string) => `/api/public/invoices/i/${token}`;

async function post<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin" });
  const answer = (await response.json().catch(() => null)) as (T & { error?: { message?: string } }) | null;
  if (!response.ok) throw new Error(response.status === 404 ? "This link isn't working any more." : (answer?.error?.message ?? "That didn't work. Try again."));
  return answer as T;
}

function Business({ business, token }: { business: { name: string; hasLogo: boolean }; token: string }) {
  return (
    <div className="flex items-center gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {business.hasLogo && <img src={`${apiBase(token)}/logo`} alt="" className="max-h-12 max-w-32 rounded bg-white object-contain p-1" />}
      <span className="font-semibold">{business.name}</span>
    </div>
  );
}

/** Before the code: Send me a code, then the code box. */
export function FilesCodeBox({ view }: { view: LockedFilesJson }) {
  const [chosen, setChosen] = useState(0);
  const [sent, setSent] = useState<{ sentTo: string; minutes: number } | null>(null);
  const [code, setCode] = useState("");
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const base = apiBase(view.token);

  const sendCode = async () => {
    setBusy(true);
    setError(null);
    try {
      setSent(await post<{ sentTo: string; minutes: number }>(`${base}/code`, { to: chosen }));
      setCode("");
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-5 px-4 py-10">
      <Business business={view.business} token={view.token} />
      <div className="flex flex-col gap-1">
        <LockKeyhole aria-hidden className="mb-1 size-7 text-primary" />
        <h1 className="text-xl font-bold">{view.number ? `Invoice ${view.number}` : "Your invoice"}: photos and files</h1>
        <p className="text-muted-foreground">To keep them private, we&apos;ll email you a code to open them. It goes to the address the invoice was sent to.</p>
      </div>

      {!view.recipients.length ? (
        <Alert variant="error">There&apos;s no email address for this link yet. Ask {view.business.name} to send the invoice to you by email.</Alert>
      ) : !sent ? (
        <div className="flex flex-col gap-3">
          {view.recipients.length > 1 ? (
            <fieldset className="flex flex-col gap-1">
              <legend className="mb-1 text-sm font-medium">Send the code to</legend>
              {view.recipients.map((address, index) => (
                <label key={address + index} className="flex min-h-touch items-center gap-3 rounded-lg bg-card px-3">
                  <input type="radio" name="send-to" className="size-5 accent-[var(--primary)]" checked={chosen === index} onChange={() => setChosen(index)} />
                  <span className="break-all">{address}</span>
                </label>
              ))}
            </fieldset>
          ) : (
            <p className="flex items-center gap-2 rounded-lg bg-card px-3 py-3">
              <Mail aria-hidden className="size-5 shrink-0 text-muted-foreground" /> <span className="break-all">{view.recipients[0]}</span>
            </p>
          )}
          <Alert variant="error">{error}</Alert>
          <Button size="lg" disabled={busy} onClick={() => void sendCode()}>
            {busy ? "Sending…" : "Send me a code"}
          </Button>
        </div>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            setError(null);
            try {
              await post(`${base}/open`, { code, remember });
              window.location.reload();
            } catch (failure) {
              setError((failure as Error).message);
              setCode("");
              setBusy(false);
            }
          }}
        >
          <p className="text-sm text-muted-foreground">
            We&apos;ve emailed a code to <span className="font-medium text-foreground">{sent.sentTo}</span>. It works for {sent.minutes} minutes.
          </p>
          <Field
            label="Code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
            required
            autoFocus
          />
          <label className="flex min-h-touch items-center gap-3">
            <Checkbox checked={remember} onCheckedChange={(checked) => setRemember(checked === true)} />
            <span>
              <span className="block">Remember this device</span>
              <span className="block text-sm text-muted-foreground">For 30 days, so you won&apos;t need a code next time.</span>
            </span>
          </label>
          <Alert variant="error">{error}</Alert>
          <Button type="submit" size="lg" disabled={busy || code.length !== 6}>
            {busy ? "Checking…" : "Open"}
          </Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={() => void sendCode()}>
            Send a new code
          </Button>
        </form>
      )}
    </main>
  );
}

/** A photo full size, with arrows to the next and back, and its download. */
function PhotoViewer({ photos, index, base, onIndex, onClose }: { photos: OpenFilesJson["attachments"]; index: number; base: string; onIndex: (next: number) => void; onClose: () => void }) {
  const photo = photos[index]!;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={photo.title}
      className="fixed inset-0 z-50 flex flex-col bg-black/95 text-white"
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
        if (event.key === "ArrowRight" && index < photos.length - 1) onIndex(index + 1);
        if (event.key === "ArrowLeft" && index > 0) onIndex(index - 1);
      }}
    >
      <div className="flex items-center gap-2 px-2 py-2">
        <Button variant="ghost" className="size-touch px-0 text-white" aria-label="Close" onClick={onClose} autoFocus>
          <X />
        </Button>
        <span className="min-w-0 flex-1 truncate text-sm">
          {photo.title} <span className="text-white/60">· {index + 1} of {photos.length}</span>
        </span>
        <a href={`${base}/file/${photo.id}?v=download`} className="inline-flex min-h-touch items-center gap-1 px-3 text-sm font-semibold">
          <Download className="size-4" /> Original
        </a>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${base}/file/${photo.id}?v=view`} alt={photo.title} className="max-h-full max-w-full object-contain" />
        {index > 0 && (
          <button type="button" aria-label="Back" className="absolute left-2 top-1/2 flex size-touch -translate-y-1/2 items-center justify-center rounded-full bg-black/50" onClick={() => onIndex(index - 1)}>
            <ChevronLeft />
          </button>
        )}
        {index < photos.length - 1 && (
          <button type="button" aria-label="Next" className="absolute right-2 top-1/2 flex size-touch -translate-y-1/2 items-center justify-center rounded-full bg-black/50" onClick={() => onIndex(index + 1)}>
            <ChevronRight />
          </button>
        )}
      </div>
      {photo.detail && <p className="px-4 py-3 text-center text-sm text-white/70">{photo.detail}</p>}
    </div>
  );
}

/** After the code: the invoice, its photos and files. */
export function FilesPage({ view }: { view: OpenFilesJson }) {
  const base = apiBase(view.token);
  const photos = view.attachments.filter((attachment) => attachment.kind === "image");
  const files = view.attachments.filter((attachment) => attachment.kind !== "image");
  const [open, setOpen] = useState<number | null>(null);
  const { invoice } = view;
  const ends = view.endsAt ? new Date(view.endsAt).toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" }) : null;

  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-6 px-4 py-6 sm:py-10">
      <Business business={view.business} token={view.token} />

      <section className="flex flex-col gap-3 rounded-xl bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-xl font-bold">
              {invoice.documentTitle} {invoice.number}
            </h1>
            <p className="text-muted-foreground">{invoice.title}</p>
            {invoice.siteAddress && <p className="text-sm text-muted-foreground">{invoice.siteAddress}</p>}
          </div>
          <span className={cn("rounded-full px-3 py-1 text-sm font-semibold", invoice.paid ? "bg-success/15 text-success" : "bg-muted")}>{invoice.paid ? "Paid" : `${invoice.owing} to pay`}</span>
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-muted-foreground">Total</dt>
            <dd className="font-semibold tabular-nums">{invoice.total}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Issued</dt>
            <dd>{invoice.issueDate}</dd>
          </div>
          {invoice.dueDate && !invoice.paid && (
            <div>
              <dt className="text-muted-foreground">Due</dt>
              <dd>{invoice.dueDate}</dd>
            </div>
          )}
        </dl>
        {/* Side by side when they fit; otherwise one under the other, both full width (22rem is about what the two need). */}
        <div className="@container">
          <div className="grid gap-2 @min-[22rem]:flex">
            <Button variant="outline" asChild>
              <a href={`${base}/pdf`}>
                <FileText /> Download invoice
              </a>
            </Button>
            {view.attachments.length > 0 && (
              <Button asChild>
                <a href={`${base}/all`}>
                  <Download /> Download all
                </a>
              </Button>
            )}
          </div>
        </div>
      </section>

      {photos.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Photos ({photos.length})</h2>
          <ul className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 sm:gap-2">
            {photos.map((photo, index) => (
              <li key={photo.id}>
                <button type="button" className="block w-full overflow-hidden rounded-lg bg-muted" onClick={() => setOpen(index)} aria-label={`Open ${photo.title}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`${base}/file/${photo.id}?v=thumb`} alt="" loading="lazy" className="aspect-square w-full object-cover" />
                </button>
                <p className="mt-1 truncate text-xs text-muted-foreground">{photo.title}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {files.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Files ({files.length})</h2>
          <ul className="flex flex-col gap-1">
            {files.map((file) => (
              <li key={file.id}>
                <a href={`${base}/file/${file.id}?v=download`} className="flex min-h-touch items-center gap-3 rounded-lg bg-card px-3 py-2.5">
                  <FileText aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{file.title}</span>
                    <span className="block truncate text-sm text-muted-foreground">{[file.group, file.size != null ? formatBytes(file.size) : null].filter(Boolean).join(" · ")}</span>
                  </span>
                  <Download aria-label="Download" className="size-5 shrink-0 text-primary" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!view.attachments.length && <p className="text-muted-foreground">There are no photos or files with this invoice.</p>}

      <p className="text-sm text-muted-foreground">
        From {view.business.name}. {ends ? `This link works until ${ends}. ` : ""}Download anything you want to keep.
      </p>

      {open != null && photos[open] && <PhotoViewer photos={photos} index={open} base={base} onIndex={setOpen} onClose={() => setOpen(null)} />}
    </main>
  );
}

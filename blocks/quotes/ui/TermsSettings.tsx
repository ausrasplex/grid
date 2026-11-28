"use client";

// Settings › Terms & conditions: the business's T&C PDFs. Each quote
// template picks one (Settings › Document templates), and each quote can
// change it. A new version never changes quotes already sent.

import { useEffect, useRef, useState } from "react";
import { Archive, Download, Eye, FileUp, Loader2, Pencil, Plus, RotateCcw } from "lucide-react";
import { Alert, Badge, Button, Field, PageHeader, PageViewer, Section, Sheet, SheetContent, api, useAction } from "@grid/ui";

export interface TermsJson {
  id: string;
  name: string;
  archived: boolean;
  versions: { id: string; number: number; pages: number; createdAt: string; by: string | null; current: boolean }[];
}

const day = (date: string) => new Date(date).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

async function uploadPdf(file: File): Promise<string> {
  const form = new FormData();
  form.append("file", file, file.name);
  const response = await fetch("/api/files", { method: "POST", body: form });
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error?.message ?? "Upload failed");
  return data.id as string;
}

/** A PDF picker button. */
function PdfButton({ label, busy, onFile, variant = "outline" }: { label: string; busy: boolean; onFile: (file: File) => void; variant?: "outline" | "default" }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button type="button" variant={variant} disabled={busy} onClick={() => input.current?.click()}>
        {busy ? <Loader2 className="animate-spin" /> : <FileUp />} {busy ? "Uploading…" : label}
      </Button>
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onFile(file);
        }}
      />
    </>
  );
}

function Viewer({ version, name, onClose }: { version: { id: string; number: number }; name: string; onClose: () => void }) {
  const [pages, setPages] = useState<{ key: string; pages: [number, number][] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    api<{ key: string; pages: [number, number][] }>(`/quotes/terms/versions/${version.id}/pages`).then(
      (result) => current && setPages(result),
      (failure: Error) => current && setError(failure.message),
    );
    return () => void (current = false);
  }, [version.id]);
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="sm:max-w-3xl" title={`${name} · version ${version.number}`}>
        <div className="flex flex-col gap-3 px-2">
          <Button variant="outline" asChild className="self-start">
            <a href={`/api/quotes/terms/versions/${version.id}/pdf`}>
              <Download /> Download
            </a>
          </Button>
          {error ? (
            <Alert variant="error">Couldn&apos;t show it: {error}</Alert>
          ) : !pages ? (
            <div className="flex items-center justify-center gap-2 py-12 text-muted-foreground">
              <Loader2 className="size-5 animate-spin" /> Getting it ready…
            </div>
          ) : (
            <PageViewer title={`${name}.pdf`} pages={pages.pages.map(([width, height], index) => ({ src: `/api/quotes/terms/versions/${version.id}/pages/${pages.key}/p${index + 1}.jpg`, width, height }))} />
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function TermsSettings({ initial, canManage }: { initial: TermsJson[]; canManage: boolean }) {
  const [list, setList] = useState(initial);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [viewing, setViewing] = useState<{ version: { id: string; number: number }; name: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const action = useAction();
  const reload = async () => setList(await api<TermsJson[]>("/quotes/terms"));

  const active = list.filter((terms) => !terms.archived);
  const archived = list.filter((terms) => terms.archived);

  const card = (terms: TermsJson) => {
    const current = terms.versions.find((version) => version.current) ?? terms.versions[0];
    const older = terms.versions.filter((version) => version !== current);
    return (
      <Section
        key={terms.id}
        title={terms.name}
        description={current ? `Version ${current.number} · ${current.pages} ${current.pages === 1 ? "page" : "pages"} · ${day(current.createdAt)}${current.by ? ` by ${current.by}` : ""}` : undefined}
        actions={terms.archived ? <Badge variant="outline">Archived</Badge> : undefined}
      >
        <div className="flex flex-wrap gap-2">
          {current && (
            <Button type="button" variant="outline" onClick={() => setViewing({ version: current, name: terms.name })}>
              <Eye /> View
            </Button>
          )}
          {canManage && !terms.archived && (
            <PdfButton
              label="Upload a new version"
              busy={busyId === terms.id}
              onFile={(file) =>
                action.run(async () => {
                  setBusyId(terms.id);
                  try {
                    await api(`/quotes/terms/${terms.id}/versions`, { method: "POST", body: { fileId: await uploadPdf(file) } });
                    await reload();
                  } finally {
                    setBusyId(null);
                  }
                })
              }
            />
          )}
          {canManage && (
            <Button type="button" variant="ghost" onClick={() => setRenaming({ id: terms.id, name: terms.name })}>
              <Pencil /> Rename
            </Button>
          )}
          {canManage && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => action.run(async () => (await api(`/quotes/terms/${terms.id}`, { method: "PATCH", body: { archived: !terms.archived } }), await reload()))}
            >
              {terms.archived ? <RotateCcw /> : <Archive />} {terms.archived ? "Bring back" : "Archive"}
            </Button>
          )}
        </div>
        {older.length > 0 && (
          <details className="mt-3">
            <summary className="cursor-pointer text-sm font-medium text-muted-foreground">Older versions ({older.length})</summary>
            <ul className="mt-2 flex flex-col gap-1">
              {older.map((version) => (
                <li key={version.id} className="flex items-center justify-between gap-2 text-sm">
                  <span>
                    Version {version.number} · {version.pages} pages · {day(version.createdAt)}
                  </span>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setViewing({ version, name: terms.name })}>
                    <Eye /> View
                  </Button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </Section>
    );
  };

  return (
    <>
      <PageHeader
        title="Terms & conditions"
        subtitle="Your T&C as PDFs. Each quote template picks one, and each quote can change it or go without. Quotes already sent keep the version they went with."
        actions={
          canManage ? (
            <Button type="button" onClick={() => setAdding(true)}>
              <Plus /> Add
            </Button>
          ) : undefined
        }
      />
      <div className="flex flex-col gap-4">
        <Alert variant="error">{action.error}</Alert>
        {!active.length && <Alert>No Terms &amp; conditions yet. Add your T&amp;C PDF, then pick it on a quote template in Settings › Document templates.</Alert>}
        {active.map(card)}
        {archived.length > 0 && (
          <details>
            <summary className="mb-2 cursor-pointer text-sm font-semibold text-muted-foreground">Archived ({archived.length})</summary>
            <div className="flex flex-col gap-4">{archived.map(card)}</div>
          </details>
        )}
      </div>

      <Sheet open={adding} onOpenChange={setAdding}>
        <SheetContent title="Add Terms & conditions" description="Give them a name you'll recognise, then pick the PDF.">
          <div className="flex flex-col gap-4 px-2">
            <Field label="Name" value={newName} onChange={(event) => setNewName(event.target.value)} placeholder="e.g. Homeowner T&C" autoFocus />
            <PdfButton
              label="Pick the PDF"
              variant="default"
              busy={action.busy}
              onFile={(file) =>
                action.run(async () => {
                  const name = newName.trim() || file.name.replace(/\.pdf$/i, "");
                  await api("/quotes/terms", { method: "POST", body: { name, fileId: await uploadPdf(file) } });
                  setAdding(false);
                  setNewName("");
                  await reload();
                })
              }
            />
            <Alert variant="error">{action.error}</Alert>
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={!!renaming} onOpenChange={(open) => !open && setRenaming(null)}>
        <SheetContent
          title="Rename"
          footer={
            <Button
              type="button"
              disabled={action.busy || !renaming?.name.trim()}
              onClick={() =>
                action.run(async () => {
                  await api(`/quotes/terms/${renaming!.id}`, { method: "PATCH", body: { name: renaming!.name.trim() } });
                  setRenaming(null);
                  await reload();
                })
              }
            >
              Save
            </Button>
          }
        >
          <div className="px-2">{renaming && <Field label="Name" value={renaming.name} onChange={(event) => setRenaming({ ...renaming, name: event.target.value })} autoFocus />}</div>
        </SheetContent>
      </Sheet>

      {viewing && <Viewer version={viewing.version} name={viewing.name} onClose={() => setViewing(null)} />}
    </>
  );
}

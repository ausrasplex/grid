"use client";

// Settings › Reports (docs/reports-block.md "Settings › Reports"): the
// business's Titles, Severity tags and Standards books, and whether issued
// items go on the job's Checklist. Add, change, move up, hide or show.
// Hiding keeps it on reports that already used it.
import { useState, type ReactNode } from "react";
import { ArrowUp } from "lucide-react";
import { Alert, Button, Field, PageHeader, Section, Stack, Switch, SwitchText, api, cn, rowLines, useAction } from "@grid/ui";
import { SEVERITY_COLOUR_NAMES, SEVERITY_DOT, SeverityTag } from "./shared";

export interface TitleJson {
  id: string;
  name: string;
  hidden: boolean;
}
export interface SeverityJson {
  id: string;
  name: string;
  colour: string;
  hidden: boolean;
}
export interface StandardJson {
  id: string;
  title: string;
  code: string;
  version: string;
  name: string;
  hidden: boolean;
  useCount: number;
}

const COLOURS = Object.keys(SEVERITY_DOT);

interface Props {
  titles: TitleJson[];
  severities: SeverityJson[];
  standards: StandardJson[];
  addToChecklist: boolean;
  checklistOn: boolean;
  /** A Standards Block is installed: only then are Standards books listed here. */
  standardsOn: boolean;
  canManage: boolean;
}

export function ReportSettings({ titles, severities, standards, addToChecklist, checklistOn, standardsOn, canManage }: Props) {
  const [toChecklist, setToChecklist] = useState(addToChecklist);
  const action = useAction();
  return (
    <>
      <PageHeader title="Reports" subtitle="The lists you pick from when writing a report. Hiding one keeps it on reports that already used it." />
      <Stack>
        <Section title="Checklist">
          <label className="flex items-center justify-between gap-4">
            <SwitchText
              title="Add items to the job's Checklist when a report is issued"
              description={checklistOn ? 'Each item goes on as "Report: Loose wiring", so the fixes get ticked off.' : "The Checklist Block is off for your business, so nothing is added until it's switched on in the Store."}
            />
            <Switch
              checked={toChecklist}
              disabled={!canManage || action.busy}
              onCheckedChange={(checked) =>
                void action.run(async () => {
                  const saved = await api<{ addToChecklist: boolean }>("/reports/settings", { method: "PUT", body: { addToChecklist: checked } });
                  setToChecklist(saved.addToChecklist);
                })
              }
            />
          </label>
          <Alert variant="error">{action.error}</Alert>
        </Section>
        <TitlesList initial={titles} canManage={canManage} />
        <SeverityList initial={severities} canManage={canManage} />
        {standardsOn && <StandardsList initial={standards} canManage={canManage} />}
      </Stack>
    </>
  );
}

// ---------------------------------------------------------------- one list

/**
 * A list with Add, and per row: Up, Change, Hide/Show. Each list supplies
 * how a row looks, its form fields and what Save sends.
 */
function EditableList<Row extends { id: string; hidden: boolean }, Draft>({
  title,
  description,
  path,
  rows,
  setRows,
  canManage,
  emptyDraft,
  draftOf,
  bodyOf,
  ready,
  show,
  form,
  addLabel,
}: {
  title: string;
  description: string;
  path: string;
  rows: Row[];
  setRows: (update: (rows: Row[]) => Row[]) => void;
  canManage: boolean;
  emptyDraft: Draft;
  draftOf: (row: Row) => Draft;
  bodyOf: (draft: Draft) => object;
  ready: (draft: Draft) => boolean;
  show: (row: Row) => ReactNode;
  form: (draft: Draft, setDraft: (draft: Draft) => void, autoFocus: boolean) => ReactNode;
  addLabel: string;
}) {
  const [adding, setAdding] = useState<Draft>(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Draft>(emptyDraft);
  const action = useAction();
  const shown = rows.filter((row) => !row.hidden);
  const hidden = rows.filter((row) => row.hidden);
  const replace = (saved: Row) => setRows((list) => list.map((row) => (row.id === saved.id ? saved : row)));

  const moveUp = (index: number) =>
    action.run(async () => {
      const ids = shown.map((row) => row.id);
      [ids[index - 1], ids[index]] = [ids[index]!, ids[index - 1]!];
      await api(`${path}/order`, { method: "PUT", body: { ids } });
      setRows((list) => [...ids.map((id) => list.find((row) => row.id === id)!), ...list.filter((row) => row.hidden)]);
    });

  const renderRow = (row: Row, index: number) => {
    if (editingId === row.id)
      return (
        <li key={row.id} className="px-4 py-3 sm:px-5">
          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void action.run(async () => {
                replace(await api<Row>(`${path}/${row.id}`, { method: "PUT", body: bodyOf(editing) }));
                setEditingId(null);
              });
            }}
          >
            {form(editing, setEditing, true)}
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => setEditingId(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!ready(editing) || action.busy}>
                Save
              </Button>
            </div>
          </form>
        </li>
      );
    return (
      <li key={row.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
        <span className={cn("flex min-w-0 flex-1 flex-col", row.hidden && "opacity-60")}>{show(row)}</span>
        {canManage && (
          <div className="flex shrink-0 gap-2">
            {!row.hidden && index > 0 && (
              <Button variant="outline" size="icon" aria-label="Move up" title="Move up" disabled={action.busy} onClick={() => void moveUp(index)}>
                <ArrowUp className="size-4" />
              </Button>
            )}
            <Button
              variant="outline"
              onClick={() => {
                setEditing(draftOf(row));
                setEditingId(row.id);
              }}
            >
              Change
            </Button>
            <Button variant="outline" disabled={action.busy} onClick={() => void action.run(async () => replace(await api<Row>(`${path}/${row.id}`, { method: "PUT", body: { hidden: !row.hidden } })))}>
              {row.hidden ? "Show" : "Hide"}
            </Button>
          </div>
        )}
      </li>
    );
  };

  return (
    <>
      <Section title={title} description={description} flush>
        <ul className={rowLines}>{shown.map(renderRow)}</ul>
        {canManage && (
          <form
            className="flex flex-col gap-3 border-t px-4 py-4 sm:px-5"
            onSubmit={(event) => {
              event.preventDefault();
              void action.run(async () => {
                const saved = await api<Row>(path, { body: bodyOf(adding) });
                setRows((list) => [...list.filter((row) => !row.hidden), saved, ...list.filter((row) => row.hidden)]);
                setAdding(emptyDraft);
              });
            }}
          >
            {form(adding, setAdding, false)}
            <div>
              <Button type="submit" disabled={!ready(adding) || action.busy}>
                {addLabel}
              </Button>
            </div>
          </form>
        )}
        {action.error && (
          <div className="px-4 pb-4 sm:px-5">
            <Alert variant="error">{action.error}</Alert>
          </div>
        )}
      </Section>
      {hidden.length > 0 && (
        <Section title={`Hidden ${title.toLowerCase()}`} description="Not offered on new items. Reports that already used them keep them." flush>
          <ul className={rowLines}>{hidden.map(renderRow)}</ul>
        </Section>
      )}
    </>
  );
}

// ---------------------------------------------------------------- the three lists

function TitlesList({ initial, canManage }: { initial: TitleJson[]; canManage: boolean }) {
  const [rows, setRows] = useState(initial);
  return (
    <EditableList
      title="Titles"
      description="What each item is called. Tap one when adding an item, or type your own."
      path="/reports/titles"
      rows={rows}
      setRows={setRows}
      canManage={canManage}
      emptyDraft=""
      draftOf={(row) => row.name}
      bodyOf={(name) => ({ name })}
      ready={(name) => !!name.trim()}
      show={(row) => <span className="font-semibold break-words">{row.name}</span>}
      form={(name, setName, autoFocus) => <Field label="Title" placeholder="e.g. Overloaded circuit" value={name} autoFocus={autoFocus} onChange={(event) => setName(event.target.value)} />}
      addLabel="Add title"
    />
  );
}

function SeverityList({ initial, canManage }: { initial: SeverityJson[]; canManage: boolean }) {
  const [rows, setRows] = useState(initial);
  return (
    <EditableList
      title="Severity tags"
      description="How bad each item is. One tag per item, shown in its colour."
      path="/reports/severities"
      rows={rows}
      setRows={setRows}
      canManage={canManage}
      emptyDraft={{ name: "", colour: "GREY" }}
      draftOf={(row) => ({ name: row.name, colour: row.colour })}
      bodyOf={(draft) => draft}
      ready={(draft) => !!draft.name.trim()}
      show={(row) => (
        <span>
          <SeverityTag name={row.name} colour={row.colour} />
        </span>
      )}
      form={(draft, setDraft, autoFocus) => (
        <>
          <Field label="Tag" placeholder="e.g. Fix before handover" value={draft.name} autoFocus={autoFocus} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">Colour</legend>
            <div className="flex flex-wrap gap-2">
              {COLOURS.map((colour) => (
                <button
                  key={colour}
                  type="button"
                  aria-pressed={draft.colour === colour}
                  onClick={() => setDraft({ ...draft, colour })}
                  className={cn("inline-flex h-touch items-center gap-2 rounded-full border px-3 text-sm font-medium", draft.colour === colour ? "border-primary bg-hover" : "border-input")}
                >
                  <span aria-hidden className={cn("size-3 rounded-full", SEVERITY_DOT[colour])} />
                  {SEVERITY_COLOUR_NAMES[colour]}
                </button>
              ))}
            </div>
          </fieldset>
        </>
      )}
      addLabel="Add tag"
    />
  );
}

function StandardsList({ initial, canManage }: { initial: StandardJson[]; canManage: boolean }) {
  const [rows, setRows] = useState(initial);
  return (
    <EditableList
      title="Standards books"
      description="Each book with its version, e.g. AS/NZS 3000:2018 Wiring Rules. A new version is its own book, so older reports keep the version they used. Clauses are typed on each item."
      path="/reports/standards"
      rows={rows}
      setRows={setRows}
      canManage={canManage}
      emptyDraft={{ title: "", code: "", version: "" }}
      draftOf={(row) => ({ title: row.title, code: row.code, version: row.version })}
      bodyOf={(draft) => draft}
      ready={(draft) => !!draft.code.trim()}
      show={(row) => (
        <>
          <span className="font-semibold break-words">{row.name}</span>
          <span className="text-sm text-muted-foreground">{[row.title || null, row.useCount ? `Used ${row.useCount} time${row.useCount === 1 ? "" : "s"}` : null].filter(Boolean).join(" · ")}</span>
        </>
      )}
      form={(draft, setDraft, autoFocus) => (
        <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
          <Field label="Code" placeholder="AS/NZS 3000" value={draft.code} autoFocus={autoFocus} onChange={(event) => setDraft({ ...draft, code: event.target.value })} />
          <Field label="Version" placeholder="2018" inputMode="numeric" value={draft.version} onChange={(event) => setDraft({ ...draft, version: event.target.value })} />
          <div className="sm:col-span-2">
            <Field label="Title" placeholder="Wiring Rules" value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
          </div>
        </div>
      )}
      addLabel="Add book"
    />
  );
}

"use client";

// Service on a tool's page, when switched on (docs/worker-assets-block.md):
// your own routines, like "Test & tag every 3 months, must pass", each with
// when it's next due, and the log of tests and services done. Your own
// reminders: nothing is blocked and no business is told.
import { useState } from "react";
import { CheckCircle2, MoreHorizontal, Pencil, Plus, Trash2, XCircle } from "lucide-react";
import { Alert, Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, Field, Section, SelectField, Sheet, SheetContent, api, cn, useAction } from "@grid/ui";
import { dayText } from "./format";
import { Chip, Pill, TextArea, Tick, todayHere, type DueJson } from "./shared";

export interface RoutineJson {
  id: string;
  name: string;
  everyMonths: number | null;
  mustPass: boolean;
  notes: string | null;
  lastDone: string | null;
  due: DueJson;
}

export interface CheckJson {
  id: string;
  date: string;
  title: string;
  result: "PASS" | "FAIL";
  doneBy: string | null;
  tagColour: string | null;
  notes: string | null;
  routineIds: string[];
}

const TAG_COLOUR_WORDS: Record<string, string> = { RED: "Red", GREEN: "Green", BLUE: "Blue", YELLOW: "Yellow" };
const TAG_DOT: Record<string, string> = { RED: "bg-red-600", GREEN: "bg-green-600", BLUE: "bg-blue-600", YELLOW: "bg-yellow-400" };

/** The AS/NZS 3760 colour for a date (the same rotation as dates.ts). */
function tagColourFor(day: string) {
  const month = Number(day.slice(5, 7));
  if (month === 12 || month <= 2) return "RED";
  if (month <= 5) return "GREEN";
  if (month <= 8) return "BLUE";
  return "YELLOW";
}

const isTestAndTag = (name: string) => /test\s*(&|and|n)\s*tag/i.test(name);

export function ServiceCard({ assetId, routines, checks }: { assetId: string; routines: RoutineJson[]; checks: CheckJson[] }) {
  const [editingRoutine, setEditingRoutine] = useState<RoutineJson | "new" | null>(null);
  const [editingCheck, setEditingCheck] = useState<CheckJson | "new" | null>(null);
  const action = useAction();
  const names = new Map(routines.map((routine) => [routine.id, routine.name]));

  return (
    <Section title="Service" description="Your own reminders for test & tag and regular care. Nothing is blocked and nobody else is told.">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col">
          {routines.length === 0 && <p className="py-2 text-sm text-muted-foreground">No routines yet. Add test & tag to get a reminder before it's due.</p>}
          {routines.map((routine) => (
            <div key={routine.id} className="flex items-center gap-3 border-t py-3 first:border-t-0">
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="font-bold">{routine.name}</span>
                <span className="text-xs font-medium text-muted-foreground">
                  {[routine.everyMonths ? `Every ${routine.everyMonths} month${routine.everyMonths === 1 ? "" : "s"}` : "No set interval", routine.mustPass ? "must pass" : null, routine.lastDone ? `last ${dayText(routine.lastDone)}` : null].filter(Boolean).join(" · ")}
                </span>
                <span>
                  <Chip tone={routine.due.tone}>{routine.due.text}</Chip>
                </span>
              </span>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" aria-label={`Options for ${routine.name}`}>
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-48">
                  <DropdownMenuItem onSelect={() => setEditingRoutine(routine)}>
                    <Pencil /> Edit
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => {
                      if (!window.confirm(`Remove ${routine.name}? The log stays.`)) return;
                      void action.run(async () => (await api(`/workerassets/${assetId}/routines/${routine.id}`, { method: "DELETE" }), window.location.reload()));
                    }}
                  >
                    <Trash2 /> Remove
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ))}
          <div className="mt-1 flex flex-wrap gap-2">
            <Button onClick={() => setEditingCheck("new")}>
              <CheckCircle2 /> Log a test or service
            </Button>
            <Button variant="outline" onClick={() => setEditingRoutine("new")}>
              <Plus /> Add routine
            </Button>
          </div>
        </div>

        {checks.length > 0 && (
          <div className="flex flex-col">
            <h3 className="text-sm font-semibold text-muted-foreground">Log</h3>
            {checks.map((check) => (
              <div key={check.id} className="flex items-center gap-3 border-t py-3 first:border-t-0">
                {check.result === "PASS" ? <CheckCircle2 className="size-5 shrink-0 text-success" aria-label="Passed" /> : <XCircle className="size-5 shrink-0 text-destructive" aria-label="Failed" />}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-semibold">{check.title}</span>
                  <span className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    {dayText(check.date)}
                    {check.doneBy ? ` · ${check.doneBy}` : ""}
                    {check.routineIds.length > 0 && ` · ${check.routineIds.map((id) => names.get(id) ?? "a removed routine").join(", ")}`}
                    {check.tagColour && (
                      <span className="inline-flex items-center gap-1">
                        · <span className={cn("inline-block size-2.5 rounded-full", TAG_DOT[check.tagColour])} aria-hidden /> {TAG_COLOUR_WORDS[check.tagColour]} tag
                      </span>
                    )}
                  </span>
                  {check.notes && <span className="text-sm whitespace-pre-line">{check.notes}</span>}
                </span>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" aria-label={`Options for ${check.title} on ${dayText(check.date)}`}>
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent className="w-48">
                    <DropdownMenuItem onSelect={() => setEditingCheck(check)}>
                      <Pencil /> Edit
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      variant="destructive"
                      onSelect={() => {
                        if (!window.confirm("Delete this entry from the log?")) return;
                        void action.run(async () => (await api(`/workerassets/${assetId}/checks/${check.id}`, { method: "DELETE" }), window.location.reload()));
                      }}
                    >
                      <Trash2 /> Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            ))}
          </div>
        )}
        <Alert variant="error">{action.error}</Alert>
      </div>
      {editingRoutine && <RoutineForm assetId={assetId} routine={editingRoutine === "new" ? null : editingRoutine} onClose={() => setEditingRoutine(null)} />}
      {editingCheck && <CheckForm assetId={assetId} routines={routines} check={editingCheck === "new" ? null : editingCheck} onClose={() => setEditingCheck(null)} />}
    </Section>
  );
}

function RoutineForm({ assetId, routine, onClose }: { assetId: string; routine: RoutineJson | null; onClose: () => void }) {
  const [name, setName] = useState(routine?.name ?? "Test & tag");
  const [everyMonths, setEveryMonths] = useState(routine?.everyMonths ? String(routine.everyMonths) : "3");
  const [mustPass, setMustPass] = useState(routine?.mustPass ?? true);
  const [notes, setNotes] = useState(routine?.notes ?? "");
  const action = useAction();
  const save = () =>
    void action.run(async () => {
      const body = { name, everyMonths: everyMonths ? Number(everyMonths) : null, mustPass, notes };
      await (routine ? api(`/workerassets/${assetId}/routines/${routine.id}`, { method: "PUT", body }) : api(`/workerassets/${assetId}/routines`, { body }));
      window.location.reload();
    });
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        title={routine ? `Edit ${routine.name}` : "Add routine"}
        footer={
          <>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button disabled={action.busy || !name.trim()} onClick={save}>
              Save
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4 px-2">
          <Field label="What is it?" placeholder="e.g. Test & tag" value={name} onChange={(event) => setName(event.target.value)} autoFocus={!routine} />
          <SelectField
            label="How often"
            value={everyMonths}
            onChange={(event) => setEveryMonths(event.target.value)}
            options={[
              { value: "1", label: "Every month" },
              { value: "3", label: "Every 3 months (construction sites)" },
              { value: "6", label: "Every 6 months" },
              { value: "12", label: "Every 12 months" },
              { value: "24", label: "Every 2 years" },
              { value: "", label: "No set interval" },
            ]}
          />
          <Tick checked={mustPass} onChange={setMustPass}>
            Must be passed (only a pass restarts the countdown)
          </Tick>
          <TextArea id="worker-routine-notes" label="Notes (optional)" rows={2} value={notes} onChange={setNotes} />
          <Alert variant="error">{action.error}</Alert>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function CheckForm({ assetId, routines, check, onClose }: { assetId: string; routines: RoutineJson[]; check: CheckJson | null; onClose: () => void }) {
  const [date, setDate] = useState(check?.date ?? todayHere());
  const [routineIds, setRoutineIds] = useState<string[]>(check?.routineIds ?? (routines.length === 1 ? [routines[0]!.id] : []));
  const [title, setTitle] = useState(check?.title ?? (routines.length === 1 ? routines[0]!.name : ""));
  const [result, setResult] = useState<"PASS" | "FAIL">(check?.result ?? "PASS");
  const [doneBy, setDoneBy] = useState(check?.doneBy ?? "");
  const [tagColour, setTagColour] = useState(check?.tagColour ?? "");
  const [notes, setNotes] = useState(check?.notes ?? "");
  const action = useAction();
  const covered = routines.filter((routine) => routineIds.includes(routine.id));
  const showColour = covered.some((routine) => isTestAndTag(routine.name)) || isTestAndTag(title);
  const toggle = (id: string) => {
    const next = routineIds.includes(id) ? routineIds.filter((entry) => entry !== id) : [...routineIds, id];
    setRoutineIds(next);
    if (!title.trim() || routines.some((routine) => routine.name === title)) setTitle(routines.filter((routine) => next.includes(routine.id)).map((routine) => routine.name).join(" and "));
  };
  const save = () =>
    void action.run(async () => {
      const body = { date, routineIds, title, result, doneBy, tagColour: showColour ? tagColour || tagColourFor(date) : null, notes };
      await (check ? api(`/workerassets/${assetId}/checks/${check.id}`, { method: "PUT", body }) : api(`/workerassets/${assetId}/checks`, { body }));
      window.location.reload();
    });
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        title={check ? "Edit log entry" : "Log a test or service"}
        footer={
          <>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button disabled={action.busy || !title.trim() || !date} onClick={save}>
              Save
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4 px-2">
          {routines.length > 0 && (
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">What it covered</span>
              <div className="flex flex-wrap gap-2">
                {routines.map((routine) => (
                  <Pill key={routine.id} on={routineIds.includes(routine.id)} onClick={() => toggle(routine.id)}>
                    {routine.name}
                  </Pill>
                ))}
              </div>
            </div>
          )}
          <Field label="What was done" placeholder="e.g. Test & tag" value={title} onChange={(event) => setTitle(event.target.value)} />
          <Field label="Date" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          <div className="flex flex-wrap gap-2">
            <Pill on={result === "PASS"} onClick={() => setResult("PASS")}>
              <CheckCircle2 /> Pass
            </Pill>
            <Pill on={result === "FAIL"} onClick={() => setResult("FAIL")}>
              <XCircle /> Fail
            </Pill>
          </div>
          <Field label="Done by (optional)" placeholder="e.g. Spark Safe Testing, or me" value={doneBy} onChange={(event) => setDoneBy(event.target.value)} />
          {showColour && (
            <SelectField
              label="Tag colour"
              value={tagColour || tagColourFor(date)}
              onChange={(event) => setTagColour(event.target.value)}
              options={Object.entries(TAG_COLOUR_WORDS).map(([value, label]) => ({ value, label }))}
              hint="Filled in from the date (AS/NZS 3760 colours). Change it if your site uses its own."
            />
          )}
          <TextArea id="worker-check-notes" label="Notes (optional)" rows={2} value={notes} onChange={setNotes} />
          <Alert variant="error">{action.error}</Alert>
        </div>
      </SheetContent>
    </Sheet>
  );
}

"use client";

// Visits on the job page (docs/scheduling-block.md), right under the job's
// Details: a row of small date cards, one per visit ("THU 3 Dec, 8:00 –
// 10:00"), like Home's work week. Tapping a card opens what can be done with
// that visit (Confirm, Done, Change, Not done yet, Cancel). Marking the last
// open visit done asks "Mark job complete?" (never automatic).
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CalendarCheck, CalendarDays, CalendarX, Check, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import {
  Alert,
  Button,
  Scroller,
  Sheet,
  SheetContent,
  api,
  cn,
  useAction,
} from "@grid/ui";
import { VisitSheet } from "./VisitSheet";
import type { VisitJson } from "./types";

export function JobVisits({
  jobId,
  jobName,
  initial,
  today,
  defaultLengthMinutes,
  canBook,
  canComplete,
  canDelete,
  readOnly,
}: {
  jobId: string;
  jobName: string;
  initial: VisitJson[];
  today: string;
  defaultLengthMinutes: number;
  canBook: boolean;
  canComplete: boolean;
  /** Owners and Admins: Delete a visit booked by mistake (Recently deleted first). */
  canDelete: boolean;
  /** Archived or finished: shown, not changed. */
  readOnly: boolean;
}) {
  const [visits, setVisits] = useState(initial);
  const [editing, setEditing] = useState<VisitJson | "new" | null>(null);
  const [askComplete, setAskComplete] = useState(false);
  /** The visit whose card was tapped (its sheet is open). */
  const [picked, setPicked] = useState<string | null>(null);
  const router = useRouter();
  const action = useAction();
  const bookable = canBook && !readOnly;

  // "Book" on the Schedule's To be booked list opens this with ?book=1.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("book") !== "1") return;
    url.searchParams.delete("book");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    if (bookable) setEditing("new");
  }, [bookable]);

  const put = (visit: VisitJson) =>
    setVisits((list) => {
      const next = list.some((entry) => entry.id === visit.id) ? list.map((entry) => (entry.id === visit.id ? visit : entry)) : [...list, visit];
      return next.sort((first, second) => Number(first.status === "CANCELLED") - Number(second.status === "CANCELLED") || first.startsAt.localeCompare(second.startsAt));
    });

  const setStatus = (visit: VisitJson, status: VisitJson["status"]) =>
    action.run(async () => {
      const result = await api<{ visit: VisitJson; askToComplete: boolean }>(`/scheduling/visits/${visit.id}/status`, { body: { status } });
      put(result.visit);
      if (result.askToComplete && canComplete) setAskComplete(true);
    });
  const remove = (visit: VisitJson) =>
    action.run(async () => {
      if (!window.confirm("Delete this visit? Only for one booked by mistake: Cancel keeps it as history. An Admin can put it back from Settings › Recently deleted.")) return;
      await api(`/scheduling/visits/${visit.id}`, { method: "DELETE" });
      setPicked(null);
      setVisits((list) => list.filter((entry) => entry.id !== visit.id));
      router.refresh();
    });
  const confirm = (visit: VisitJson) => action.run(async () => put(await api<VisitJson>(`/scheduling/visits/${visit.id}/confirm`, { method: "POST" })));

  const live = visits.filter((visit) => visit.status !== "CANCELLED");
  const cancelled = visits.length - live.length;
  const opened = picked ? (visits.find((visit) => visit.id === picked) ?? null) : null;

  return (
    // Same look as the job's Quote and Invoices cards (Dec 2026): icon, title
    // and a 44px + in a 60px row, then the visits.
    <section className="overflow-hidden rounded-xl bg-card" aria-label="Visits">
      <div className={cn("flex min-h-15 items-center gap-3 px-4 sm:px-5", bookable ? "py-2" : "py-3")}>
        <CalendarDays className="size-5 text-primary" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Visits</span>
          {(live.length === 0 || cancelled > 0) && <span className="block truncate text-sm text-muted-foreground">{live.length === 0 ? "Not booked yet" : `${cancelled} cancelled`}</span>}
        </span>
        {bookable && (
          <Button size="icon" variant="outline" onClick={() => setEditing("new")} aria-label="Book a visit" title="Book a visit">
            <Plus />
          </Button>
        )}
      </div>
      {live.length > 0 && (
        <Scroller axis="x" className="px-4 pb-4 sm:px-5">
          <ul className="flex gap-2 pb-1">
            {live.map((visit) => (
              <li key={visit.id} className="shrink-0">
                <DateCard visit={visit} today={today} onOpen={() => setPicked(visit.id)} />
              </li>
            ))}
          </ul>
        </Scroller>
      )}
      {action.error && (
        <div className="px-4 pb-3 sm:px-5">
          <Alert variant="error">{action.error}</Alert>
        </div>
      )}

      {/* What can be done with the visit you tapped. */}
      <Sheet open={!!opened} onOpenChange={(open) => !open && setPicked(null)}>
        {opened && (
          <SheetContent desktop="dialog" title={opened.when} description={[opened.label, opened.notes].filter(Boolean).join(" · ") || jobName}>
            <VisitActions
              visit={opened}
              today={today}
              bookable={bookable}
              busy={action.busy}
              onChange={() => {
                setPicked(null);
                setEditing(opened);
              }}
              onConfirm={() => void confirm(opened)}
              onDelete={canDelete && !readOnly ? () => void remove(opened) : undefined}
              onStatus={(status) => {
                if (status === "CANCELLED") setPicked(null);
                void setStatus(opened, status);
              }}
            />
          </SheetContent>
        )}
      </Sheet>

      {editing && (
        <VisitSheet
          open
          onOpenChange={(open) => !open && setEditing(null)}
          jobId={jobId}
          jobName={jobName}
          visit={editing === "new" ? null : editing}
          today={today}
          defaultLengthMinutes={defaultLengthMinutes}
          onSaved={(visit) => {
            put(visit);
            router.refresh();
          }}
        />
      )}

      <Sheet open={askComplete} onOpenChange={setAskComplete}>
        <SheetContent
          desktop="dialog"
          title="Mark job complete?"
          description="That was the last booked visit. Finish the job now, or leave it open to book another."
          footer={
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => setAskComplete(false)}>
                Not yet
              </Button>
              <Button
                className="flex-1"
                disabled={action.busy}
                onClick={() =>
                  void action.run(async () => {
                    await api(`/projects/${jobId}/status`, { body: { status: "COMPLETED" } });
                    setAskComplete(false);
                    router.refresh();
                  })
                }
              >
                Mark complete
              </Button>
            </div>
          }
        >
          <span />
        </SheetContent>
      </Sheet>
    </section>
  );
}

/** "08:00" → "8:00". */
const shortTime = (time: string) => time.replace(/^0/, "");

/** One visit as a small date card: day, date, month, then the time and what it's for. */
function DateCard({ visit, today, onOpen }: { visit: VisitJson; today: string; onOpen: () => void }) {
  const date = new Date(`${visit.day}T00:00:00`);
  const isToday = visit.day === today;
  const tentative = visit.isTentative && visit.status === "BOOKED";
  const done = visit.status === "DONE";
  const time = visit.isAllDay ? "All day" : `${shortTime(visit.startTime)} – ${shortTime(visit.endTime)}`;
  const lastDay = visit.lastDay !== visit.day ? new Date(`${visit.lastDay}T00:00:00`).toLocaleDateString("en-AU", { weekday: "short", day: "numeric" }) : null;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${visit.when}${tentative ? ", tentative" : ""}${done ? ", done" : ""}`}
      className={cn(
        "flex h-full w-24 flex-col items-center gap-1 rounded-lg border bg-muted/40 px-2 pt-2 pb-2.5 text-center hover:bg-hover",
        isToday && "border-primary",
        tentative && "border-dashed",
        done && "opacity-60",
      )}
    >
      <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{date.toLocaleDateString("en-AU", { weekday: "short" })}</span>
      <span className="text-2xl leading-none font-bold">{date.getDate()}</span>
      <span className="text-xs text-muted-foreground">{date.toLocaleDateString("en-AU", { month: "short" })}</span>
      <span className="my-1 h-0.5 w-3/4 rounded-full bg-primary" aria-hidden />
      <span className="flex items-center gap-1 text-xs font-medium">
        {done && <Check className="size-3" aria-hidden />}
        {done ? "Done" : time}
      </span>
      {lastDay && <span className="text-xs text-muted-foreground">to {lastDay}</span>}
      {tentative && <span className="text-xs text-muted-foreground">Tentative</span>}
      {visit.label && <span className="line-clamp-2 text-xs text-muted-foreground">{visit.label}</span>}
    </button>
  );
}

/** The buttons in a visit's sheet: only what makes sense for it now. */
function VisitActions({
  visit,
  today,
  bookable,
  busy,
  onChange,
  onConfirm,
  onStatus,
  onDelete,
}: {
  visit: VisitJson;
  today: string;
  bookable: boolean;
  busy: boolean;
  onChange: () => void;
  onConfirm: () => void;
  onStatus: (status: VisitJson["status"]) => void;
  /** Owners only. */
  onDelete?: () => void;
}) {
  // Every button has an icon; Cancel and Delete drop "visit", the sheet is
  // already about the visit. On tablets and up, the main action stays full
  // width and Change, Cancel and Delete share the row under it, on phones too (Dec 2026).
  const deleteButton = onDelete && (
    <Button variant="destructiveOutline" disabled={busy} onClick={onDelete}>
      <Trash2 aria-hidden /> Delete
    </Button>
  );
  if (!bookable && deleteButton) return <div className="flex flex-col gap-2">{deleteButton}</div>;
  if (!bookable) return <p className="text-sm text-muted-foreground">{visit.status === "DONE" ? "Done." : visit.isTentative ? "Tentative." : "Booked."}</p>;
  const started = visit.day <= today;
  return (
    <div className="flex flex-col gap-2">
      {visit.status === "BOOKED" && visit.isTentative && (
        <Button disabled={busy} onClick={onConfirm}>
          <CalendarCheck aria-hidden /> Confirm
        </Button>
      )}
      {visit.status === "BOOKED" && started && (
        <Button variant={visit.isTentative ? "outline" : "default"} disabled={busy} onClick={() => onStatus("DONE")}>
          <Check aria-hidden /> Mark done
        </Button>
      )}
      {visit.status === "DONE" && (
        <Button variant="outline" disabled={busy} onClick={() => onStatus("BOOKED")}>
          <RotateCcw aria-hidden /> Not done yet
        </Button>
      )}
      {/* Change, Cancel and Delete in one row when they fit, else two to a row (Dec 2026, phones too). */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))] gap-2 [&>*]:px-2">
        {visit.status === "BOOKED" && (
          <Button variant="outline" onClick={onChange}>
            <Pencil aria-hidden /> Change
          </Button>
        )}
        {visit.status === "BOOKED" && (
          <Button variant="destructiveOutline" disabled={busy} onClick={() => onStatus("CANCELLED")}>
            <CalendarX aria-hidden /> Cancel
          </Button>
        )}
        {deleteButton}
      </div>
    </div>
  );
}

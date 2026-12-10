"use client";

// Move to another floor (docs/stage-2-projects.md "Moving a job to another
// floor"). A job started on the wrong floor, or moved upstairs: pick the floor
// it's on now (From) and the floor it should be on (To), tick which drawing
// sheets go too, and everything else on that floor follows (photos, notes,
// gear left there). One floor at a time: the job's other floors aren't
// touched. The server checks it all again.

import { useMemo, useState } from "react";
import { ArrowDown, MoveRight } from "lucide-react";
import { Alert, Button, Checkbox, FormActions, Section, Stack, api, cn, useAction } from "@grid/ui";

interface Place {
  buildingId: string;
  levelId: string | null;
  name: string;
  /** One of the job's work areas (false: off the job, with things still on it). */
  onJob: boolean;
  things: string[];
  sheets: { id: string; name: string }[];
}

interface Building {
  id: string;
  name: string;
  kind: "MULTI" | "SINGLE";
  levels: { id: string; name: string; shortName: string; label?: string }[];
}

const placeKey = (place: { buildingId: string; levelId: string | null }) => `${place.buildingId}:${place.levelId ?? ""}`;

export function MoveArea({
  job,
  places,
  buildings,
  startFrom,
}: {
  job: { id: string; name: string };
  places: Place[];
  buildings: Building[];
  /** Opened from a floor (unticking it in Covers, or the Outside current areas card). */
  startFrom: { buildingId: string; levelId: string | null } | null;
}) {
  const firstFrom = (startFrom && places.find((place) => placeKey(place) === placeKey(startFrom))) ?? (places.length === 1 ? places[0]! : null);
  const [fromKey, setFromKey] = useState<string | null>(firstFrom ? placeKey(firstFrom) : null);
  const [toKey, setToKey] = useState<string | null>(null);
  const from = places.find((place) => placeKey(place) === fromKey) ?? null;
  // Every sheet ticked to start with; unticked ones stay on the old floor.
  const [leftBehind, setLeftBehind] = useState<Set<string>>(new Set());
  const action = useAction();

  const onJobKeys = useMemo(() => new Set(places.filter((place) => place.onJob).map(placeKey)), [places]);
  const movingSheets = from ? from.sheets.filter((sheet) => !leftBehind.has(sheet.id)) : [];
  const toName = toKey ? nameOf(buildings, toKey) : null;

  const pickFrom = (key: string) => {
    setFromKey(key);
    setLeftBehind(new Set());
    if (key === toKey) setToKey(null);
  };

  const move = () =>
    void action.run(async () => {
      if (!from || !toKey) return;
      const [buildingId, levelId] = toKey.split(":");
      await api(`/projects/${job.id}/move-area`, {
        body: {
          from: { buildingId: from.buildingId, levelId: from.levelId },
          to: { buildingId: buildingId!, levelId: levelId || null },
          sheetIds: movingSheets.map((sheet) => sheet.id),
        },
      });
      window.location.href = `/jobs/${job.id}/area/${buildingId}${levelId ? `/${levelId}` : ""}`;
    });

  return (
    <Stack>
      {/* 1. From: skipped when the job's only on one floor. */}
      {places.length > 1 ? (
        <Section title="Move from" description="The floor things are on now. Only this floor moves: the job's other floors stay as they are.">
          <div className="flex flex-col gap-2" role="radiogroup" aria-label="Move from">
            {places.map((place) => (
              <Choice key={placeKey(place)} on={placeKey(place) === fromKey} onClick={() => pickFrom(placeKey(place))}>
                <span className="flex items-center gap-2 font-semibold">
                  {place.name}
                  {!place.onJob && <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">Not on this job</span>}
                </span>
                <span className="text-sm text-muted-foreground">{place.things.length ? place.things.join(", ") : "Nothing on it yet"}</span>
              </Choice>
            ))}
          </div>
        </Section>
      ) : (
        from && (
          <Section title="Moving from" description={from.things.length ? from.things.join(", ") : "Nothing on it yet: just the job moves."}>
            <p className="text-lg font-semibold">{from.name}</p>
          </Section>
        )
      )}

      {/* 2. To: any floor on the site. */}
      {from && (
        <Section title="Move to" description="Any floor on this site. A floor that's already on the job is joined with it.">
          <div className="flex flex-col gap-3">
            {buildings.map((building) => {
              const choices: { key: string; label: string; title: string }[] =
                building.kind === "SINGLE" || building.levels.length === 0
                  ? [{ key: placeKey({ buildingId: building.id, levelId: null }), label: building.name, title: building.name }]
                  : building.levels.map((level) => ({ key: placeKey({ buildingId: building.id, levelId: level.id }), label: level.shortName, title: level.label ?? level.name }));
              return (
                <fieldset key={building.id} className="rounded-xl bg-muted/40 p-3">
                  <legend className="sr-only">{building.name}</legend>
                  {buildings.length > 1 && <p className="mb-2 font-semibold">{building.name}</p>}
                  <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={`Move to, ${building.name}`}>
                    {choices.map((choice) => {
                      const isFrom = choice.key === fromKey;
                      const on = choice.key === toKey;
                      return (
                        <button
                          key={choice.key}
                          type="button"
                          role="radio"
                          aria-checked={on}
                          disabled={isFrom}
                          title={isFrom ? `${choice.title} (moving from here)` : onJobKeys.has(choice.key) ? `${choice.title} (already on this job)` : choice.title}
                          onClick={() => setToKey(choice.key)}
                          className={cn(
                            "relative h-10 min-w-12 rounded-md border-2 px-3 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-40",
                            on ? "border-primary bg-accent text-accent-foreground" : "border-transparent bg-muted hover:bg-hover",
                          )}
                        >
                          {choice.label}
                          {/* A dot: already on this job (moving there joins the two). */}
                          {onJobKeys.has(choice.key) && !isFrom && <span aria-hidden className="absolute top-1 right-1 size-1.5 rounded-full bg-primary" />}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              );
            })}
            <p className="text-xs text-muted-foreground">
              <span aria-hidden className="mr-1 inline-block size-1.5 rounded-full bg-primary align-middle" /> Already on this job
            </p>
          </div>
        </Section>
      )}

      {/* 3. Drawing sheets: a Level 3 drawing might still belong on Level 3. */}
      {from && from.sheets.length > 0 && (
        <Section title="Drawing sheets" description={`Ticked sheets go to the new floor with their pins, icons, checklists and markups. Unticked ones stay on ${from.name}, with anything pinned to them.`}>
          <div className="flex flex-col">
            {from.sheets.map((sheet) => {
              const ticked = !leftBehind.has(sheet.id);
              return (
                <label key={sheet.id} className="flex min-h-touch items-center gap-3 py-1">
                  <Checkbox
                    checked={ticked}
                    onCheckedChange={(checked) =>
                      setLeftBehind((current) => {
                        const next = new Set(current);
                        if (checked) next.delete(sheet.id);
                        else next.add(sheet.id);
                        return next;
                      })
                    }
                  />
                  <span className="min-w-0 flex-1 truncate">{sheet.name}</span>
                  {!ticked && <span className="text-xs text-muted-foreground">Stays</span>}
                </label>
              );
            })}
          </div>
        </Section>
      )}

      {/* 4. What happens. */}
      {from && toName && (
        <Section title="What moves">
          <div className="flex flex-col items-start gap-1">
            <p className="font-semibold">{from.name}</p>
            <ArrowDown className="size-4 text-muted-foreground" aria-hidden />
            <p className="font-semibold">{toName}</p>
          </div>
          <ul className="mt-3 list-disc pl-5 text-sm">
            {from.things.filter((line) => !line.includes("plan sheet")).map((line) => (
              <li key={line}>{line}</li>
            ))}
            {from.sheets.length > 0 && (
              <li>
                {movingSheets.length} of {from.sheets.length} plan sheet{from.sheets.length === 1 ? "" : "s"}
              </li>
            )}
            {!from.things.length && <li>Nothing yet: just the job moves.</li>}
          </ul>
          <p className="mt-3 text-sm text-muted-foreground">
            {onJobKeys.has(toKey!) ? `${toName} is already on this job, so the two are joined.` : `${toName} is added to the job.`}{" "}
            {from.onJob ? `${from.name} comes off the job, unless the job covers the whole building.` : ""} Anything in Recently deleted from {from.name} goes too, so it comes back in the right place.
          </p>
        </Section>
      )}

      <Alert variant="error">{action.error}</Alert>
      <FormActions>
        <Button asChild variant="outline" size="lg">
          <a href={`/jobs/${job.id}/settings`}>Cancel</a>
        </Button>
        <Button size="lg" disabled={!from || !toKey || action.busy} onClick={move}>
          <MoveRight /> {action.busy ? "Moving…" : toName ? `Move to ${toName}` : "Move"}
        </Button>
      </FormActions>
    </Stack>
  );
}

/** "Level 4", or "Tower B · Level 4" on sites with more than one building. */
function nameOf(buildings: Building[], key: string): string | null {
  const [buildingId, levelId] = key.split(":");
  const building = buildings.find((candidate) => candidate.id === buildingId);
  if (!building) return null;
  if (!levelId) return building.name;
  const level = building.levels.find((candidate) => candidate.id === levelId);
  if (!level) return null;
  const levelName = level.label ?? level.name;
  return buildings.length > 1 ? `${building.name} · ${levelName}` : levelName;
}

function Choice({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={cn(
        "flex min-h-touch w-full items-center gap-3 rounded-lg border-2 px-3 py-2 text-left",
        on ? "border-primary bg-accent text-accent-foreground" : "border-transparent bg-muted hover:bg-hover",
      )}
    >
      <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full border-2", on ? "border-primary" : "border-input")}>
        {on && <span className="size-3 rounded-full bg-primary" />}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">{children}</span>
    </button>
  );
}

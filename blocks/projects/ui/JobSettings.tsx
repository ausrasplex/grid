"use client";

// Job settings: details (with how the job came in), job number and Covers.
// Taking a floor off Covers that still has things on it asks first: move them
// to another floor, or leave them there (they then show under "Outside
// current areas" on the job page). "Move to another floor" is under Covers.

import { titleCase } from "@grid/core";
import { useState } from "react";
import { MoveRight, TriangleAlert } from "lucide-react";
import { Alert, Button, Field, FormActions, Section, SelectField, Sheet, SheetContent, Stack, api, useAction } from "@grid/ui";
import { ClientPicker } from "@grid/block-clients/components";
import { CoversPicker, type Cover } from "./CoversPicker";
import { pickable } from "@grid/block-sites/structure";

interface Props {
  job: {
    id: string;
    name: string;
    client: { id: string; name: string } | null;
    /** How this job came in, when it's not the client's own. */
    leadSourceId: string | null;
    jobNumber: string | null;
    covers: Cover[];
    archived: boolean;
  };
  /** What's on each of the job's floors (and any it's left), for the warning when one comes off Covers. */
  places: { buildingId: string; levelId: string | null; name: string; onJob: boolean; things: string[] }[];
  clients: { canPick: boolean; canAdd: boolean };
  /** The business's lead sources (hidden ones only if this job has one), and the job's client's; null when clients can't be seen. */
  leadSources: { options: { id: string; name: string }[]; clientSource: string | null } | null;
  site: { name: string; buildings: { id: string; name: string; kind: "MULTI" | "SINGLE"; archivedAt?: Date | null; levels: { id: string; name: string; shortName: string; archivedAt?: Date | null }[] }[] };
}

export function JobSettings({ job, places, site, clients, leadSources }: Props) {
  const [name, setName] = useState(job.name);
  const [client, setClient] = useState(job.client);
  const [leadSourceId, setLeadSourceId] = useState(job.leadSourceId ?? "");
  // The client's own only applies while it's the same client.
  const clientSource = client?.id === job.client?.id ? (leadSources?.clientSource ?? null) : null;
  const [jobNumber, setJobNumber] = useState(job.jobNumber ?? "");
  const [covers, setCovers] = useState<Cover[]>(job.covers);
  const action = useAction();
  // Archived buildings and levels only show when the job is already on them.
  const buildings = pickable(site.buildings, job.covers);
  const simple = buildings.length === 1 && buildings[0]!.kind === "SINGLE";
  // Floors coming off the job that still have things on them, once Save is pressed.
  const [leaving, setLeaving] = useState<typeof places>([]);
  const canMove = !simple && !job.archived;

  const save = async () => {
    setLeaving([]);
    const ok = await action.run(() =>
      api(`/projects/${job.id}`, {
        method: "PATCH",
        body: {
          name,
          ...(clients.canPick ? { clientId: client?.id ?? null } : {}),
          ...(leadSources ? { leadSourceId: leadSourceId || null } : {}),
          jobNumber,
          ...(simple ? {} : { covers }),
        },
      }),
    );
    if (ok) window.location.href = `/jobs/${job.id}`;
  };

  return (
    <>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          // Ask first when a floor with things on it is coming off the job.
          const comingOff = simple ? [] : places.filter((place) => place.onJob && place.things.length > 0 && !stillCovered(covers, place));
          if (comingOff.length) return setLeaving(comingOff);
          await save();
        }}
      >
        <Stack>
          <Section title="Details">
            <div className="flex flex-col gap-4">
              <Field label="Job name" value={name} onChange={(event) => setName(event.target.value)} onBlur={() => setName((current) => titleCase(current))} required />
              {clients.canPick ? (
                <ClientPicker value={client} onChange={setClient} canAdd={clients.canAdd} />
              ) : (
                client && <Field label="Client" value={client.name} readOnly disabled />
              )}
              {leadSources && (
                <SelectField
                  label="How this job came in"
                  hint="Only change it when it's not how the client first found you, like a past client who found you again on Google."
                  options={[
                    { value: "", label: clientSource ? `Same as the client (${clientSource})` : "Same as the client" },
                    ...leadSources.options.map((source) => ({ value: source.id, label: source.name })),
                  ]}
                  value={leadSourceId}
                  onChange={(event) => setLeadSourceId(event.target.value)}
                />
              )}
              <Field label="Job number" value={jobNumber} onChange={(event) => setJobNumber(event.target.value)} required />
            </div>
          </Section>
          {!simple && (
            <Section
              title="What it covers"
              description="Taking a level off never deletes anything. If it still has photos, notes or plans on it, Grid asks whether to move them first."
            >
              <CoversPicker buildings={buildings} value={covers} onChange={setCovers} />
              {canMove && (
                <Button asChild variant="outline" size="lg" block className="mt-4">
                  <a href={`/jobs/${job.id}/move`}>
                    <MoveRight /> Move to another floor…
                  </a>
                </Button>
              )}
            </Section>
          )}
          <Alert variant="error">{action.error}</Alert>
          <FormActions>
            <Button asChild variant="outline" size="lg">
              <a href={`/jobs/${job.id}`}>Cancel</a>
            </Button>
            <Button type="submit" size="lg" disabled={action.busy || (!simple && covers.length === 0)}>
              {action.busy ? "Saving…" : "Save"}
            </Button>
          </FormActions>
        </Stack>
      </form>

      {/* A floor with things on it is coming off the job: move them, or leave them there. */}
      <Sheet open={leaving.length > 0} onOpenChange={(isOpen) => !isOpen && setLeaving([])}>
        <SheetContent desktop="dialog" title={leaving.length === 1 ? `${leaving[0]!.name} still has things on it` : "These floors still have things on them"} description="Taking a floor off the job never deletes anything.">
          <div className="flex flex-col gap-3 px-2 pt-2">
            <div className="flex gap-3 rounded-lg border border-border bg-muted p-3 text-sm">
              <TriangleAlert className="size-5 shrink-0 text-primary" aria-hidden />
              <ul className="flex flex-col gap-1">
                {leaving.map((place) => (
                  <li key={`${place.buildingId}:${place.levelId ?? ""}`}>
                    <strong>{place.name}:</strong> {place.things.join(", ")}
                  </li>
                ))}
              </ul>
            </div>
            <p className="text-sm">
              <strong>Move them</strong> if the job was set up on the wrong floor: they go with it, one floor at a time (other changes here aren&apos;t saved).{" "}
              <strong>Leave them</strong> to keep them on that floor: they show under &ldquo;Outside current areas&rdquo; on the job.
            </p>
            <FormActions>
              <Button type="button" variant="outline" size="lg" onClick={() => setLeaving([])}>
                Cancel
              </Button>
              <Button type="button" variant="outline" size="lg" disabled={action.busy} onClick={() => void save()}>
                Leave them there
              </Button>
              {canMove && (
                <Button asChild size="lg">
                  <a href={`/jobs/${job.id}/move/${leaving[0]?.buildingId}${leaving[0]?.levelId ? `/${leaving[0].levelId}` : ""}`}>
                    <MoveRight /> Move them to…
                  </a>
                </Button>
              )}
            </FormActions>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

/** Is a floor still on the job with these Covers (its own, or its whole building)? */
function stillCovered(covers: Cover[], place: { buildingId: string; levelId: string | null }): boolean {
  return covers.some((cover) => cover.buildingId === place.buildingId && (cover.levelId === place.levelId || cover.levelId === null));
}

"use client";

// Start a quote: what it's for, who for, where. Lines come next.
// Every quote is on a job (docs/stage-2-projects.md "Job first, then quote"):
// from a job's Quote card it's for that job; from the Quotes list a job is
// made for it at the site picked (then its building and floor) or the address.
import { addressOf, isEmptyAddress } from "@grid/core";
import { useState } from "react";
import { AddressField, Alert, Button, Field, FormActions, PageHeader, Section, api, useAction } from "@grid/ui";
import { ClientPicker, type ClientJson } from "@grid/block-clients/components";
import { PlacePicker, type PlaceValue } from "@grid/block-sites/components";

export function NewQuote({
  job,
  place: startPlace,
  client: jobClient,
  canAddClient,
  canPickSite,
}: {
  job: { id: string; name: string; address: string } | null;
  /** Started from an empty building or floor (or nothing): the site, building and floor already picked. */
  place?: PlaceValue | null;
  /** The job's client, to start with. */
  client: ClientJson | null;
  canAddClient: boolean;
  /** May see sites (sites.view): offer the site, building and floor pickers. */
  canPickSite: boolean;
}) {
  const [title, setTitle] = useState(job?.name ?? "");
  const [client, setClient] = useState<ClientJson | null>(jobClient);
  const [place, setPlace] = useState<PlaceValue | null>(startPlace ?? null);
  const [address, setAddress] = useState(() => addressOf(job ?? startPlace?.site));
  const [touched, setTouched] = useState(!!job || !!startPlace);
  const action = useAction();
  const building = place?.site.buildings.find((candidate) => candidate.id === place.buildingId);
  const level = building?.levels.find((candidate) => candidate.id === place?.levelId);
  const where = place ? [level ? (level.label ?? level.name) : null, place.site.buildings.length > 1 ? building?.name : null, place.site.name].filter(Boolean).join(" · ") : null;
  return (
    <>
      <PageHeader
        title="New quote"
        subtitle={
          job
            ? `For the job ${job.name}.`
            : where
              ? `At ${where}. A job is made here for the quote, so you can add photos and notes to it too.`
              : "What it's for, who it's for and where. A job is made for it too. You'll add the prices next."
        }
      />
      <Section>
        <form
          className="flex flex-col gap-4"
          onSubmit={async (event) => {
            event.preventDefault();
            const created = await action.run(() =>
              api<{ id: string }>("/quotes", {
                body: {
                  title,
                  clientId: client?.id ?? null,
                  siteAddress: isEmptyAddress(address) ? null : address,
                  projectId: job?.id ?? null,
                  ...(place && !job ? { siteId: place.site.id, buildingId: place.buildingId, levelId: place.levelId } : {}),
                },
              }),
            );
            if (created) window.location.href = `/quotes/${created.id}`;
          }}
        >
          <Field label="What's the job?" placeholder="e.g. Switchboard upgrade" value={title} onChange={(event) => setTitle(event.target.value)} required autoFocus />
          <ClientPicker
            value={client}
            canAdd={canAddClient}
            onChange={(value) => {
              setClient(value);
              if (value?.address && !touched) setAddress(addressOf(value));
            }}
          />
          {/* A quote for an existing job is already placed: the job says where. */}
          {!job && canPickSite && (
            <PlacePicker
              value={place}
              hint="If it's at a site you've set up, pick it (and the building and floor). Otherwise just type the address below."
              onChange={(next) => {
                setPlace(next);
                if (next && (!touched || isEmptyAddress(address))) setAddress(addressOf(next.site));
              }}
            />
          )}
          <AddressField
            sites={!job && canPickSite}
            onSite={async (match) => {
              // Picked one of your sites: it becomes the quote's site (then pick the building and floor).
              const site = await api<PlaceValue["site"]>(`/sites/${match.id}`).catch(() => null);
              if (site) setPlace({ site, buildingId: site.buildings.length === 1 ? site.buildings[0]!.id : null, levelId: null });
            }}
            label="Site address"
            hint={
              place
                ? "On the quote. Filled in from the site; change it if the quote needs to say something different."
                : job
                  ? "On the quote. Filled in from the job; change it if the quote needs to say something different."
                  : "Where the work is. The quote's job is made at this address."
            }
            value={address}
            onChange={(next) => (setAddress(next), setTouched(true))}
          />
          <Alert variant="error">{action.error}</Alert>
          <FormActions>
            <Button type="submit" size="lg" disabled={action.busy}>
              {action.busy ? "Starting…" : "Start quote"}
            </Button>
          </FormActions>
        </form>
      </Section>
    </>
  );
}

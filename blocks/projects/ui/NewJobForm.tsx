"use client";

// Start a job (docs/stage-2-projects.md §1g). For a house, the address is
// enough: its private site is found or made, and an archived one comes back
// with its history. For a managed site, pick the buildings and levels.

import { useEffect, useState } from "react";
import { emptyAddress, formatAddress, isEmptyAddress, titleCase } from "@grid/core";
import { AddressField, Alert, Button, Field, FormActions, Icon, PageHeader, Section, Stack, api, useAction, useApi } from "@grid/ui";
import { ClientPicker, type ClientJson } from "@grid/block-clients/components";
import { pickable } from "@grid/block-sites/structure";
import { CoversPicker, type Cover } from "./CoversPicker";

interface Site {
  id: string;
  name: string;
  address: string;
  kind: "MANAGED" | "PRIVATE";
  buildings: { id: string; name: string; kind: "MULTI" | "SINGLE"; archivedAt?: Date | string | null; levels: { id: string; name: string; shortName: string; archivedAt?: Date | string | null }[] }[];
}

interface AddressCheck {
  siteId: string;
  name: string;
  archived: boolean;
  activeJobs: number;
  totalJobs: number;
}

/** A new job only goes on buildings and levels that aren't archived. */
function liveSite(site: Site | null): Site | null {
  return site && { ...site, buildings: pickable(site.buildings) };
}

/** Covers start empty unless there's only one obvious answer. */
function defaultCovers(site: Site | null): Cover[] {
  if (site?.buildings.length === 1 && site.buildings[0]!.kind === "SINGLE") return [{ buildingId: site.buildings[0]!.id, levelId: null }];
  return [];
}

export function NewJobForm({
  site: startSite,
  cover,
  clients,
  nextJobNumber,
}: {
  site: Site | null;
  /** What the job will get if no number is typed (Settings › Job numbers). */
  nextJobNumber: string;
  /** Already picked (from an empty floor's "Add job"). */
  cover?: Cover;
  clients: { canPick: boolean; canAdd: boolean };
}) {
  const [name, setName] = useState("");
  const [client, setClient] = useState<ClientJson | null>(null);
  const [jobNumber, setJobNumber] = useState("");
  const [ownNumber, setOwnNumber] = useState(false);
  const [address, setAddress] = useState(emptyAddress);
  // The site: from the page, or picked from "Your sites" in the address box.
  const [site, setSite] = useState<Site | null>(() => liveSite(startSite));
  const [covers, setCovers] = useState<Cover[]>(cover ? [cover] : defaultCovers(liveSite(startSite)));
  const [check, setCheck] = useState<AddressCheck | null>(null);
  const action = useAction();

  // "You've worked here before": look the address up as it's typed.
  const addressLine = formatAddress(address);
  useEffect(() => {
    if (site || addressLine.length < 6) return setCheck(null);
    const timer = setTimeout(async () => {
      try {
        setCheck(await api<AddressCheck | null>(`/projects/address-check?address=${encodeURIComponent(addressLine)}`));
      } catch {
        setCheck(null);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [addressLine, site]);

  const needsCovers = !!site && !(site.buildings.length === 1 && site.buildings[0]!.kind === "SINGLE");

  return (
    <>
      <PageHeader title="New job" meta={site ? site.name : undefined} />
      {site && !startSite && (
        <div className="-mt-2 mb-4">
          <Button type="button" variant="ghost" size="sm" onClick={() => (setSite(null), setCovers([]))}>
            Not this site? Type an address instead
          </Button>
        </div>
      )}
      <form
        className="flex flex-col gap-4"
        onSubmit={async (event) => {
          event.preventDefault();
          const body = {
            name,
            ...(client ? { clientId: client.id } : {}),
            ...(ownNumber && jobNumber.trim() ? { jobNumber } : {}),
            ...(site ? { siteId: site.id, covers } : { address }),
          };
          const created = await action.run(() => api<{ id: string }>("/projects", { body }));
          if (created) window.location.href = `/jobs/${created.id}`;
        }}
      >
        <Stack>
          {!site && (
            <Section title="Where's the job?">
              <div className="flex flex-col gap-3">
                <AddressField
                  label="Address"
                  placeholder="12 Smith St, Brunswick VIC 3056"
                  value={address}
                  onChange={setAddress}
                  sites
                  onSite={async (match) => {
                    // A house's address is enough (the job finds its site). A precinct or centre
                    // switches to that site, so its buildings and levels can be ticked.
                    if (match.kind !== "MANAGED") return;
                    const full = await api<Site>(`/sites/${match.id}`).catch(() => null);
                    if (full) (setSite(liveSite(full)), setCovers(defaultCovers(liveSite(full))));
                  }}
                  required
                />
                {check && (
                  <Alert variant={check.archived ? "success" : "info"}>
                    {check.archived
                      ? `You've worked at ${check.name} before (${check.totalJobs} earlier job${check.totalJobs === 1 ? "" : "s"}). The site comes back from the archive with its history and notes.`
                      : `This goes on your existing site ${check.name}, which has ${check.activeJobs} active job${check.activeJobs === 1 ? "" : "s"}.`}
                  </Alert>
                )}
                <ManagedSitePicker />
              </div>
            </Section>
          )}

          <Section title="The job">
            <div className="flex flex-col gap-4">
              <Field label="Job name" placeholder="e.g. Switchboard upgrade" value={name} onChange={(event) => setName(event.target.value)} onBlur={() => setName((current) => titleCase(current))} required />
              {clients.canPick && (
                <ClientPicker
                  value={client}
                  canAdd={clients.canAdd}
                  hint="Optional. Lets you find the job by their name."
                  onChange={(picked) => {
                    setClient(picked);
                    // Their address is often the job's.
                    if (picked?.addressParts && !site && isEmptyAddress(address)) setAddress(picked.addressParts);
                  }}
                />
              )}
              {ownNumber ? (
                <div className="flex flex-col gap-2">
                  <Field label="Job number" hint={`Leave it empty to use ${nextJobNumber}.`} autoComplete="off" autoFocus value={jobNumber} onChange={(event) => setJobNumber(event.target.value)} />
                  <Button
                    type="button"
                    variant="link"
                    className="min-h-touch self-start"
                    onClick={() => {
                      setOwnNumber(false);
                      setJobNumber("");
                    }}
                  >
                    Use {nextJobNumber} instead
                  </Button>
                </div>
              ) : (
                <div className="flex min-h-touch flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-col">
                    <span className="text-sm text-muted-foreground">Job number</span>
                    <span className="font-semibold tabular-nums">{nextJobNumber}</span>
                  </div>
                  <Button type="button" variant="outline" onClick={() => setOwnNumber(true)}>
                    Use my own number
                  </Button>
                </div>
              )}
            </div>
          </Section>

          {needsCovers && site && (
            <Section title="What does it cover?" description="Tick the buildings or levels this job works on. You can change it later.">
              <CoversPicker buildings={site.buildings} value={covers} onChange={setCovers} />
            </Section>
          )}

          <Alert variant="error">{action.error}</Alert>
          <FormActions>
            <Button type="submit" size="lg" disabled={action.busy || (needsCovers && covers.length === 0)}>
              {action.busy ? "Starting…" : "Start job"}
            </Button>
          </FormActions>
        </Stack>
      </form>
    </>
  );
}

/** Jobs at a precinct, centre or school go on its managed site instead of an address. */
function ManagedSitePicker() {
  const [open, setOpen] = useState(false);
  const { data } = useApi<{ id: string; name: string; address: string; kind: string }[]>(open ? "/sites?tab=active" : null);
  const managed = (data ?? []).filter((site) => site.kind === "MANAGED");
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="min-h-touch self-start text-sm font-semibold text-primary">
        Working at a precinct, centre or school? Pick its site instead
      </button>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      {data && managed.length === 0 && <p className="text-sm text-muted-foreground">No managed sites yet. A builder or your office sets them up under Sites.</p>}
      {managed.map((site) => (
        <a key={site.id} href={`/jobs/new/${site.id}`} className="flex min-h-touch items-center gap-3 rounded-lg px-3 py-2 hover:bg-hover">
          <Icon name="building" className="size-5 text-muted-foreground" />
          <span className="min-w-0">
            <span className="block font-semibold">{site.name}</span>
            <span className="block truncate text-sm text-muted-foreground">{site.address}</span>
          </span>
        </a>
      ))}
    </div>
  );
}

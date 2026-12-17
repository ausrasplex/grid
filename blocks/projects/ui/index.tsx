// Pages for jobs and the places they happen.
//
//   /sites/<site>[/<building>[/<level>[/all]]]   site, building and level pages
//       (the "site" page below, at /jobs/site/...; next.config.ts shows it at /sites/...)
//   /sites/<site>/resume                         back to where you last were on a site
//   /jobs/<job>[/area/<building>[/<level>]]      a job, at one of its work areas
//   /jobs/<job>/settings                         job details and Covers
//   /jobs/<job>/move[/<building>[/<level>]]      move the job (and what's on a floor) to another floor
//   /jobs/new[/<site>]                           start a job
//   /jobs/search                                 Jump to
//   /jobs                                        every job in one table (phase 2e)

import { redirect } from "next/navigation";
import { can, notFound, type RequestContext } from "@grid/core";
import { ArrowLeft, Navigation, Phone } from "lucide-react";
import type { ReactNode } from "react";
import { AddMoreChip, Alert, Badge, CardLink, Icon, QuickButtons, QuickTile, LinkRow, List, PageHeader, Section, Stack, buttonVariants, cn, groupLabel, type BlockPages, type BlockPanels, type PanelRenderer, rowLines } from "@grid/ui";
import { getClient, listLeadSources, type ClientPagePanelProps } from "@grid/block-clients";
import { getSite, isPlainSite, pickable, recordLocation, type SiteStructure } from "@grid/block-sites";
import { getProject, previewNextJobNumber, secondStatuses, stageWord, jobsAt, jobsForClient, recordArea, resumeOnSite, type Area } from "../service";
import type { PlaceStartPanelProps } from "../index";
import { CopyAddressLine, CopyLink, FinishJob, NotWonButton } from "./JobActions";
import { DeleteJob } from "./DeleteJob";
import { JobRows } from "./JobRows";
import { SecondStatus, StageChip } from "./SecondStatus";
import { JobStorage } from "./JobStorage";
import { JobsTable } from "./JobsTable";
import { jobStorage, jobsTable } from "../storage";
import { JobSettings } from "./JobSettings";
import { MoveArea } from "./MoveArea";
import { jobPlaces, outsideAreas } from "../move";
import { JumpTo } from "./JumpTo";
import { LocationBar, type LocBuilding } from "./LocationBar";
import { NewJobForm } from "./NewJobForm";
import { RestorePlace } from "@grid/block-sites/components";

const date = (date: Date) => date.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
const siteHref = (siteId: string, buildingId?: string | null, levelId?: string | null) => `/sites/${siteId}${buildingId ? `/${buildingId}` : ""}${levelId ? `/${levelId}` : ""}`;
const areaHref = (job: string, area: { buildingId: string; levelId: string | null }) => `/jobs/${job}/area/${area.buildingId}${area.levelId ? `/${area.levelId}` : ""}`;

/** Buildings with active-job counts, for the breadcrumb pickers. */
function locBuildings(site: SiteStructure, counts: Record<string, number>, jobAreas?: Area[]): LocBuilding[] {
  // Archived buildings and levels only when the job is on them.
  return pickable(site.buildings, jobAreas ?? []).map((building) => ({
    id: building.id,
    name: building.name,
    kind: building.kind,
    activeJobs: counts[building.id] ?? 0,
    levels: building.levels.map((level) => ({
      id: level.id,
      name: level.label,
      shortName: level.shortName,
      activeJobs: counts[level.id] ?? 0,
      covered: jobAreas?.some((jobArea) => jobArea.levelId === level.id),
    })),
  }));
}

/** A link styled as a page action: icon-only on phones, icon + label from sm up. */
function ActionLink({ href, icon, label, primary }: { href: string; icon: string; label: string; primary?: boolean }) {
  return (
    <a href={href} aria-label={label} title={label} className={cn(buttonVariants({ variant: primary ? "default" : "outline" }), "size-touch px-0 sm:w-auto sm:px-4")}>
      <Icon name={icon} />
      <span className="hidden sm:inline">{label}</span>
    </a>
  );
}

// Archived buildings don't count (docs/stage-2-projects.md "Archiving and deleting buildings and levels").
const isHouse = (site: SiteStructure) => isPlainSite(site.buildings);

// ---------------------------------------------------------------------
// Site, building and level pages
// ---------------------------------------------------------------------

async function SitePage({ ctx, siteId }: { ctx: RequestContext; siteId: string }) {
  const { site, active, earlier, counts } = await jobsAt(ctx, { siteId });
  await recordLocation(ctx, { siteId });
  const canStructure = site.ownedByMe && can(ctx, "sites.structure.edit");
  const canRemove = site.ownedByMe && can(ctx, "sites.structure.remove");
  const liveBuildings = pickable(site.buildings);
  const canEditNotes = can(ctx, "sites.notes.edit");
  const plain = isHouse(site);
  const levelCount = liveBuildings.reduce((total, building) => total + building.levels.length, 0);

  // Laid out like the job page (docs/stage-2-projects.md "Site page layout"): Details and Site notes beside the jobs on wide screens.
  // Details: at least as tall as the small cards (60px); with just the address, it sits in the middle.
  const details = (
    <section className="flex min-h-15 flex-col justify-center overflow-hidden rounded-xl bg-card" aria-label="Details">
      <ul className={detailLines}>
        {/* Tap to copy the address (Directions is a quick button). */}
        <CopyAddressLine address={site.address} />
        {!plain && (
          <DetailLine icon="layers" label="Buildings">
            {liveBuildings.length} building{liveBuildings.length === 1 ? "" : "s"}
            {levelCount > 0 && ` · ${levelCount} level${levelCount === 1 ? "" : "s"}`}
          </DetailLine>
        )}
        {site.kind === "MANAGED" && (
          <DetailLine icon="building" label="Kind">
            Managed site
          </DetailLine>
        )}
      </ul>
    </section>
  );
  // The site's notes: a small card with the count, the list on its own page; none yet → "+ Site notes" in Add more.
  const notes =
    site.notes.length > 0 ? (
      <section className="overflow-hidden rounded-xl bg-card" aria-label="Site notes">
        <CardLink
          href={`/sites/${site.id}/notes`}
          icon={<Icon name="note" className="size-5 text-primary" />}
          title="Site notes"
          description={`${site.notes.length} note${site.notes.length === 1 ? "" : "s"}`}
        />
      </section>
    ) : canEditNotes ? (
      <section aria-label="Add more" className="overflow-hidden rounded-xl bg-card">
        <h2 className="px-4 pt-4 pb-3 text-lg font-semibold sm:px-5">Add more</h2>
        <div className="flex flex-wrap gap-2 px-4 pb-4 sm:px-5">
          <AddMoreChip href={`/sites/${site.id}/notes`} label="Site notes" />
        </div>
      </section>
    ) : null;

  return (
    <>
      <LocationBar site={site} buildings={locBuildings(site, counts)} />
      <PageHeader
        title={site.name}
        // The address (and Managed site) are in Details now; the name is enough up here.
        actions={
          <>
            <CopyLink codePath={`/sites/${site.id}/code`} />
            {canStructure && <ActionLink href={`/sites/${site.id}/settings`} icon="settings" label="Settings" />}
            {can(ctx, "projects.create") && <ActionLink href={`/jobs/new/${site.id}`} icon="plus" label="New job here" primary />}
          </>
        }
      />
      <div className="flex flex-col gap-4 sm:gap-6 xl:grid xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start 2xl:grid-cols-[minmax(0,1fr)_26rem] [&_[data-slot=card]]:rounded-xl">
        <Stack>
          {site.archivedAt && (
            <Alert variant="notice" heading={`Archived on ${date(site.archivedAt)}`}>This happened when its last job finished. Start a new job here to bring it back.</Alert>
          )}
          {/* Quick buttons, like a job's: Directions (a site has no client to call; Photo and Note belong to a job). */}
          <QuickButtons>
            <QuickTile href={mapsHref(site.address)} icon={<Navigation aria-hidden />} label="Directions" newTab />
          </QuickButtons>
          {/* Phones and tablets: the address first, for when you pull up. */}
          <div className="xl:hidden">{details}</div>
          {/* A house shows no buildings, but any archived granny flat or shed still shows, greyed with Restore. */}
          {(!plain || site.buildings.some((building) => building.archivedAt)) && <BuildingsSection site={site} counts={counts} canRemove={canRemove} onlyArchived={plain} />}
          <JobRows ctx={ctx} title="Current jobs" jobs={active} empty="No active jobs here" />
          {earlier.length > 0 && <JobRows ctx={ctx} title={plain ? "Earlier jobs at this address" : "Earlier jobs at this site"} jobs={earlier} />}
          <div className="xl:hidden">{notes}</div>
        </Stack>
        {/* Wide screens: the side column stays in view while the left one scrolls, just under the top bar. */}
        <Stack className="hidden xl:sticky xl:top-[calc(var(--spacing-topbar)+env(safe-area-inset-top)+1.75rem)] xl:flex soft:xl:top-[calc(4.5rem+1px+env(safe-area-inset-top)+1.25rem)]">
          {details}
          {notes}
        </Stack>
      </div>
    </>
  );
}

function BuildingsSection({ site, counts, canRemove, onlyArchived = false }: { site: SiteStructure; counts: Record<string, number>; canRemove: boolean; onlyArchived?: boolean }) {
  const live = onlyArchived ? [] : site.buildings.filter((building) => !building.archivedAt);
  const archived = site.buildings.filter((building) => building.archivedAt);
  return (
    <>
      {live.map((building) => (
        <Section key={building.id} title={building.name} description={building.kind === "MULTI" ? `${building.levels.filter((level) => !level.archivedAt).length} levels` : "Single-level"} flush>
          <List>
            {building.kind === "MULTI" && building.levels.length > 0 ? (
              building.levels.map((level) => (
                <li key={level.id} className={cn("flex items-center", level.archivedAt && "text-muted-foreground")}>
                  <a href={siteHref(site.id, building.id, level.id)} className="flex min-h-touch-lg min-w-0 flex-1 items-center gap-3 px-4 py-3 hover:bg-hover active:bg-hover sm:px-5">
                    <span className={cn("w-12 shrink-0 rounded-md bg-muted py-1 text-center text-sm font-bold", level.archivedAt && "opacity-60")}>{level.shortName}</span>
                    <span className={cn("min-w-0 flex-1 truncate font-semibold", level.archivedAt && "font-normal")}>{level.label}</span>
                    {level.archivedAt && <Badge variant="outline">Archived</Badge>}
                    {(counts[level.id] ?? 0) > 0 && <Badge variant="default">{counts[level.id]} active</Badge>}
                    <Icon name="chevron-right" className="size-5 text-muted-foreground" />
                  </a>
                  {level.archivedAt && canRemove && (
                    <span className="shrink-0 pr-4 sm:pr-5">
                      <RestorePlace kind="level" id={level.id} name={level.name} />
                    </span>
                  )}
                </li>
              ))
            ) : (
              <LinkRow
                href={siteHref(site.id, building.id)}
                icon={<Icon name="building" />}
                label={building.name}
                description={building.kind === "MULTI" ? "No levels yet" : `${counts[building.id] ?? 0} active job${counts[building.id] === 1 ? "" : "s"}`}
              />
            )}
          </List>
        </Section>
      ))}
      {/* Gone or no longer looked after: kept for old jobs, greyed (docs/stage-2-projects.md). */}
      {archived.length > 0 && (
        <Section title="Archived buildings" description="Kept for old jobs. Not offered for new jobs." flush>
          <List>
            {archived.map((building) => (
              <li key={building.id} className="flex items-center text-muted-foreground">
                <a href={siteHref(site.id, building.id)} className="flex min-h-touch-lg min-w-0 flex-1 items-center gap-3 px-4 py-3 hover:bg-hover active:bg-hover sm:px-5">
                  <Icon name="building" className="size-5 shrink-0 opacity-60" />
                  <span className="min-w-0 flex-1 truncate">{building.name}</span>
                  <Icon name="chevron-right" className="size-5" />
                </a>
                {canRemove && (
                  <span className="shrink-0 pr-4 sm:pr-5">
                    <RestorePlace kind="building" id={building.id} name={building.name} />
                  </span>
                )}
              </li>
            ))}
          </List>
        </Section>
      )}
    </>
  );
}

async function BuildingPage({ ctx, siteId, buildingId, panels }: { ctx: RequestContext; siteId: string; buildingId: string; panels: PanelRenderer }) {
  const { site, active, earlier, counts } = await jobsAt(ctx, { siteId, buildingId });
  const building = site.buildings.find((building) => building.id === buildingId);
  if (!building) throw notFound("Building not found");
  await recordLocation(ctx, { siteId, buildingId });
  return (
    <>
      <LocationBar site={site} buildings={locBuildings(site, counts)} buildingId={buildingId} />
      <PageHeader title={building.name} meta={site.name} />
      <Stack>
        {building.archivedAt && <Alert variant="notice" heading={`Archived on ${date(building.archivedAt)}`}>Kept for old jobs. It isn&apos;t offered for new jobs until it&apos;s restored.</Alert>}
        {building.kind === "MULTI" && <BuildingsSection site={{ ...site, buildings: [{ ...building, archivedAt: null }] }} counts={counts} canRemove={site.ownedByMe && can(ctx, "sites.structure.remove")} />}
        {active.length > 0 ? (
          <JobRows ctx={ctx} title="Current jobs" jobs={active} />
        ) : (
          <StartHere ctx={ctx} panels={panels} place={{ siteId, buildingId, levelId: null, place: building.name }} />
        )}
        {earlier.length > 0 && <JobRows ctx={ctx} title="Finished here" jobs={earlier} />}
      </Stack>
    </>
  );
}

async function LevelPage({
  ctx,
  siteId,
  buildingId,
  levelId,
  all,
  panels,
}: {
  ctx: RequestContext;
  siteId: string;
  buildingId: string;
  levelId: string;
  all: boolean;
  panels: PanelRenderer;
}) {
  const { site, active, earlier, counts } = await jobsAt(ctx, { siteId, buildingId, levelId });
  const building = site.buildings.find((building) => building.id === buildingId);
  const level = building?.levels.find((level) => level.id === levelId);
  if (!building || !level) throw notFound("Level not found");
  // A job is picked automatically when it's the only one on the level.
  if (!all && active.length === 1) redirect(areaHref(active[0]!.id, { buildingId, levelId }));
  await recordLocation(ctx, { siteId, buildingId, levelId });
  return (
    <>
      <LocationBar site={site} buildings={locBuildings(site, counts)} buildingId={buildingId} levelId={levelId} />
      <PageHeader title={level.name} meta={[level.use, site.buildings.length > 1 ? building.name : null, site.name].filter(Boolean).join(" · ")} />
      <Stack>
        {(level.archivedAt ?? building.archivedAt) && (
          <Alert variant="notice" heading={`${level.archivedAt ? level.name : building.name} archived on ${date((level.archivedAt ?? building.archivedAt)!)}`}>Kept for old jobs. It isn&apos;t offered for new jobs until it&apos;s restored.</Alert>
        )}
        {active.length > 0 ? (
          <JobRows ctx={ctx} title="Jobs on this level" jobs={active} />
        ) : (
          <StartHere
            ctx={ctx}
            panels={panels}
            place={{ siteId, buildingId, levelId, place: site.buildings.length > 1 ? `${level.label} · ${building.name}` : level.label }}
          />
        )}
        {earlier.length > 0 && <JobRows ctx={ctx} title={`Finished here (${earlier.length})`} jobs={earlier} />}
      </Stack>
    </>
  );
}

/**
 * An empty building or floor: start work right here. "Add job" opens New job
 * with the site, building (and floor) already picked; other Blocks add their
 * own button through the "place.start" panel (Quotes: "Add quote").
 */
async function StartHere({ ctx, panels, place }: { ctx: RequestContext; panels: PanelRenderer; place: PlaceStartPanelProps }) {
  const others = await panels("place.start", { ...place });
  const canStart = can(ctx, "projects.create");
  const where = place.levelId ? "site, building and floor" : "site and building";
  return (
    <Section
      title={`Nothing ${place.levelId ? "on" : "in"} ${place.place} yet`}
      description={canStart || others.length ? `Start here: the ${where} are filled in for you.` : `No active jobs ${place.levelId ? "on this level" : "in this building"}.`}
    >
      {(canStart || others.length > 0) && (
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {canStart && (
            <a href={`/jobs/new/${place.siteId}/${place.buildingId}${place.levelId ? `/${place.levelId}` : ""}`} className={cn(buttonVariants({ size: "lg" }), "w-full sm:w-auto")}>
              <Icon name="plus" /> Add job
            </a>
          )}
          {others}
        </div>
      )}
    </Section>
  );
}

// ---------------------------------------------------------------------
// Job pages
// ---------------------------------------------------------------------

async function JobPage({
  ctx,
  jobId,
  want,
  panels,
}: {
  ctx: RequestContext;
  jobId: string;
  want: { buildingId: string; levelId: string | null } | null;
  panels: PanelRenderer;
}) {
  const job = await getProject(ctx, jobId);
  const { site, areas } = job;
  const same = (area: { buildingId: string; levelId: string | null }, other: { buildingId: string; levelId: string | null } | null) =>
    !!other && area.buildingId === other.buildingId && (area.levelId ?? null) === (other.levelId ?? null);

  // Which area: the one asked for, else where you were last, else the only one.
  // (An area can be outside the job's Covers: you arrived through a level that isn't covered.)
  const area: { buildingId: string; levelId: string | null } | null =
    want ?? areas.find((area) => same(area, job.lastArea)) ?? (areas.length === 1 ? areas[0]! : null);
  await recordArea(ctx, jobId, area, site.id);

  const here = await jobsAt(ctx, { siteId: site.id, buildingId: area?.buildingId, levelId: area?.levelId });
  const jobsHere = here.active.map((job) => ({
    id: job.id,
    name: job.name,
    meta: [job.jobNumber, job.clientName].filter(Boolean).join(" · ") || undefined,
    href: area ? areaHref(job.id, area) : `/jobs/${job.id}`,
  }));
  const allHref = area?.levelId ? `${siteHref(site.id, area.buildingId, area.levelId)}/all` : area && site.buildings.length > 1 ? siteHref(site.id, area.buildingId) : siteHref(site.id);
  const canEdit = job.isHost && can(ctx, "projects.edit");
  // An old Quoting job is moved along by its quote; a Not won job is opened again before anything else.
  const quoteJob = job.status === "QUOTING" || job.status === "NOT_WON";
  const canFinish = job.isHost && can(ctx, "projects.complete") && !quoteJob;
  // Close as not won: an open job whose work hasn't started (New or Quoted); Open again once it's closed.
  const canCloseNotWon = job.isHost && can(ctx, "projects.complete") && job.status === "ACTIVE" && !!job.stage;
  const canOpenAgain = job.isHost && can(ctx, "projects.complete") && job.status === "NOT_WON";
  const storage = can(ctx, "projects.complete") ? await jobStorage(ctx, job.id) : null;
  const finishLeavesSiteEmpty = job.status === "ACTIVE" && here.site.activeJobs <= 1;
  const plain = isHouse(site);
  const currentArea = area ? areas.find((entry) => same(entry, area)) : undefined;
  // Floors the job no longer covers that still have things on them (docs/stage-2-projects.md "Outside current areas").
  const outside = await outsideAreas(ctx, job.id);
  // Opened one of those floors from the card: its photos, plans… show as if it were a work area.
  const outsidePlace = area && !currentArea ? outside.find((place) => same(place, area)) : undefined;
  const outsideArea = outsidePlace ? placeArea(site, outsidePlace) : undefined;
  // Things for the whole job (the checklist), from whichever Blocks are on.
  // Job number (and Finished, Quoting…). The client is in the Details card, as a tappable line.
  const metaText = [job.jobNumber ?? job.quoteNumber, job.archivedAt ? "Archived" : job.status === "COMPLETED" ? "Finished" : job.status === "QUOTING" ? "Quoting" : job.status === "NOT_WON" ? "Not won" : null].filter(Boolean).join(" · ");
  const secondStatus = (await secondStatuses(ctx, [{ id: job.id, status: job.status, archivedAt: job.archivedAt }]))[job.id] ?? null;
  // Visits (Scheduling, core) sit right under the Details.
  const visitPanels = await panels("job.visits", { job: { id: job.id, name: job.name, status: job.status, archived: !!job.archivedAt } });
  const topPanels = await panels("job.top", { job: { id: job.id, name: job.name, status: job.status, archived: !!job.archivedAt } });
  // Link cards for the area you're in (Plans, Photos & notes, Documents, Handover), from whichever Blocks are on.
  const areaPanels = await panels("job.area", {
    job: { id: job.id, name: job.name, status: job.status, siteId: site.id },
    area: currentArea ?? outsideArea ?? null,
    areas,
    singleArea: areas.length <= 1,
  });
  // Empty Blocks offer "+ Plans", "+ Photos"… for the Add more card instead of an empty card.
  const addMorePanels = await panels("job.addmore", {
    job: { id: job.id, name: job.name, status: job.status, siteId: site.id },
    area: currentArea ?? null,
    areas,
    singleArea: areas.length <= 1,
  });
  // The quick buttons under the header: Photo and Note from Photos (Call and Directions are drawn here).
  const quickPanels = await panels("job.quick", { job: { id: job.id, name: job.name, status: job.status, archived: !!job.archivedAt } });
  // Call: the client's own number, else their business's.
  const client = job.clientId && can(ctx, "clients.view") ? await getClient(ctx, job.clientId) : null;
  const clientPhone = client?.phone || client?.business?.phone || null;
  const canEditNotes = can(ctx, "sites.notes.edit");
  // Full-width buttons just above Finish job (Attach a quote PDF).
  const actionPanels = await panels("job.actions", { job: { id: job.id, name: job.name, status: job.status, archived: !!job.archivedAt } });
  // Money for the whole job (the quote), after the link cards.
  const moneyPanels = await panels("job.money", { job: { id: job.id, name: job.name, status: job.status, archived: !!job.archivedAt } });

  // Address (opens Maps), client, started and what it covers. The job number is already under the title.
  const details = (
    <JobDetails
      address={site.address}
      client={job.clientName ? { name: job.clientName, href: job.clientId && can(ctx, "clients.view") ? `/clients/${job.clientId}` : undefined } : null}
      started={date(job.startedAt)}
      covers={plain ? null : coversText(job.covers, site)}
    />
  );

  return (
    <>
      <LocationBar
        site={site}
        buildings={locBuildings(site, here.counts, areas)}
        // No area picked yet: still show the building when the job is all in one.
        buildingId={area?.buildingId ?? (new Set(areas.map((area) => area.buildingId)).size === 1 ? areas[0]!.buildingId : null)}
        levelId={area?.levelId ?? null}
        job={{ id: job.id, name: job.name }}
        jobsHere={jobsHere.some((jobHere) => jobHere.id === job.id) ? jobsHere : [{ id: job.id, name: job.name, href: `/jobs/${job.id}` }, ...jobsHere]}
        allHref={allHref}
      />
      <PageHeader
        title={job.name}
        // Active jobs: "Active • Scheduled · Next Thu 3 Dec", from Scheduling, on its own line under the title.
        // Not started yet: "New" or "Quoted" in place of Active ("New • To be booked").
        status={
          secondStatus ? (
            <SecondStatus status={secondStatus} withActive withHint lead={stageWord(job.stage)} />
          ) : job.status === "ACTIVE" && job.stage && !job.archivedAt ? (
            <StageChip word={stageWord(job.stage)} />
          ) : undefined
        }
        // Job number (and Finished, Quoting… for jobs that aren't active).
        meta={metaText || undefined}
        actions={
          <>
            <CopyLink codePath={`/projects/${job.id}/code`} />
            {/* Job settings: the details form (editors) and Storage (people who finish jobs). */}
            {(canEdit || storage) && <ActionLink href={`/jobs/${job.id}/settings`} icon="settings" label="Settings" />}
          </>
        }
      />
      {/* Full-size cards from Blocks (Visits, Assets on site) take the small link cards' corner, so the whole column matches in both looks. */}
      <div className="flex flex-col gap-4 sm:gap-6 xl:grid xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start 2xl:grid-cols-[minmax(0,1fr)_26rem] [&_[data-slot=card]]:rounded-xl">
      <Stack>
        {job.status === "QUOTING" && (
          <Alert variant="notice" heading={job.quoteNumber ? `Quoting for ${job.quoteNumber}` : "Quoting"}>It becomes a job when the quote is accepted. Upload plans and place icons for the take-off; it stays out of the Sites list until then.</Alert>
        )}
        {job.status === "NOT_WON" && <Alert variant="notice" heading="Not won">This job was closed because the work wasn&apos;t won. Everything in it is kept in case the client comes back: open it again, or accept a quote for it.</Alert>}
        {job.archivedAt ? (
          <Alert variant="notice" heading={`Archived on ${date(job.archivedAt)}`}>
            Plans and documents are drawn again when you open them, for a quick look, and removed again after a while. Restore it to keep them, or reopen it to carry on.
          </Alert>
        ) : (
          job.status === "COMPLETED" &&
          job.completedAt && <Alert variant="notice" heading={`Finished on ${date(job.completedAt)}`}>It&apos;s listed under earlier jobs at {site.name}; reopen it to carry on.</Alert>
        )}

        {/* Quick buttons: what you reach for when you pull up (docs/stage-2-projects.md "Job page layout"). */}
        <QuickButtons>
          {clientPhone && <QuickTile href={`tel:${clientPhone.replace(/[^\d+]/g, "")}`} icon={<Phone aria-hidden />} label="Call" />}
          <QuickTile href={mapsHref(site.address)} icon={<Navigation aria-hidden />} label="Directions" newTab />
          {quickPanels}
        </QuickButtons>

        {/* Phones and tablets: the address and client first, for when you pull up to the job. */}
        <div className="xl:hidden">{details}</div>

        {visitPanels}

        {topPanels}

        {areas.length > 1 && (
          <section aria-label="Other work areas">
            <h2 className={cn("mb-2 px-1", groupLabel)}>Work areas</h2>
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
              {areas.map((entry) => {
                const on = same(entry, area);
                const label = entry.levelId ? (site.buildings.length > 1 ? `${entry.buildingName} · ${entry.shortName}` : entry.levelName!) : entry.buildingName;
                return (
                  <a
                    key={`${entry.buildingId}:${entry.levelId}`}
                    href={areaHref(job.id, entry)}
                    aria-current={on ? "location" : undefined}
                    className={cn(
                      "flex h-10 shrink-0 items-center rounded-full border-2 px-4 text-sm font-semibold whitespace-nowrap",
                      on ? "border-primary bg-accent text-accent-foreground" : "border-transparent bg-muted hover:bg-hover",
                    )}
                  >
                    {label}
                  </a>
                );
              })}
            </div>
          </section>
        )}

        {area && !currentArea && !outsideArea && <Alert>This job doesn't cover this area. Pick one of its work areas above.</Alert>}
        {outsideArea && (
          <Alert heading={`${outsidePlace!.name} isn't on this job any more`}>
            These were left here when it came off the job.{canEdit && !job.archivedAt ? <> <a className="font-semibold underline" href={`/jobs/${job.id}/move/${outsideArea.buildingId}${outsideArea.levelId ? `/${outsideArea.levelId}` : ""}`}>Move them to another floor</a>.</> : null}
          </Alert>
        )}

        {/* Things left on a floor the job no longer covers: never hidden with no way back. */}
        {outside.length > 0 && (
          <OutsideAreas jobId={job.id} places={outside} canMove={canEdit && !job.archivedAt} />
        )}

        {areaPanels.length > 0 ? (
          areaPanels
        ) : (
          <Section title={area && currentArea && !plain ? (currentArea.levelName ?? currentArea.buildingName) : "This job"}>
            <p className="text-muted-foreground">
              Photos, notes and plans for this job show here once those Blocks are on. Add them from the Store in Settings.
            </p>
          </Section>
        )}

        {/* What's still empty on the job, as "+ Plans", "+ Photos"… chips. Hidden when there's nothing to add. */}
        <section aria-label="Add more" className="hidden overflow-hidden rounded-xl bg-card has-[a]:block">
          <h2 className="px-4 pt-4 pb-3 text-lg font-semibold sm:px-5">Add more</h2>
          <div className="flex flex-wrap gap-2 px-4 pb-4 sm:px-5">
            {addMorePanels}
            {!site.notes.length && canEditNotes && <AddMoreChip href={`/sites/${site.id}/notes/${job.id}`} label="Site notes" />}
          </div>
        </section>

        {moneyPanels}
      </Stack>

      {/* Wide screens: the side column stays in view while the left one scrolls, just under the top bar. */}
      <Stack className="xl:sticky xl:top-[calc(var(--spacing-topbar)+env(safe-area-inset-top)+1.75rem)] soft:xl:top-[calc(4.5rem+1px+env(safe-area-inset-top)+1.25rem)]">
        {/* Wide screens: Details in the side column. (Phones and tablets have it at the top.) */}
        <div className="hidden xl:block">{details}</div>

        {/* The site's notes are shared by every job there: a small card here, the full list on their own page (and the Site page). */}
        {/* No notes yet: "+ Site notes" is in the Add more card instead. */}
        {site.notes.length > 0 && (
          <section className="overflow-hidden rounded-xl bg-card" aria-label="Site notes">
            <CardLink
              href={`/sites/${site.id}/notes/${job.id}`}
              icon={<Icon name="note" className="size-5 text-primary" />}
              title="Site notes"
              description={`${site.notes.length} note${site.notes.length === 1 ? "" : "s"}`}
            />
          </section>
        )}

        {actionPanels}

        {canFinish && (
          <FinishJob jobId={job.id} status={job.status as "ACTIVE" | "COMPLETED"} archived={!!job.archivedAt} archiveBytes={storage?.totals.archiveBytes ?? 0} siteName={site.name} lastActiveHere={finishLeavesSiteEmpty} />
        )}
        {(canCloseNotWon || canOpenAgain) && <NotWonButton jobId={job.id} closed={canOpenAgain} />}

      </Stack>
      </div>
    </>
  );
}

/** A place on the site as a work area (for a floor the job no longer covers). */
function placeArea(site: SiteStructure, place: { buildingId: string; levelId: string | null }): Area | undefined {
  const building = site.buildings.find((candidate) => candidate.id === place.buildingId);
  if (!building) return undefined;
  const level = place.levelId ? building.levels.find((candidate) => candidate.id === place.levelId) : undefined;
  if (place.levelId && !level) return undefined;
  return { buildingId: building.id, buildingName: building.name, levelId: level?.id ?? null, levelName: level?.label ?? null, shortName: level?.shortName ?? null };
}

/** "Outside current areas": floors off the job's Covers that still have photos, sheets or gear on them. */
function OutsideAreas({ jobId, places, canMove }: { jobId: string; places: { buildingId: string; levelId: string | null; name: string; things: string[] }[]; canMove: boolean }) {
  const placePath = (place: { buildingId: string; levelId: string | null }) => `${place.buildingId}${place.levelId ? `/${place.levelId}` : ""}`;
  return (
    <section className="overflow-hidden rounded-xl bg-card" aria-label="Outside current areas">
      <h2 className="px-4 pt-4 pb-1 text-lg font-semibold sm:px-5">Outside current areas</h2>
      <p className="px-4 pb-2 text-sm text-muted-foreground sm:px-5">These floors aren&apos;t on the job any more, but still have things on them.</p>
      <List>
        {places.map((place) => (
          <div key={placePath(place)} className="flex min-h-touch items-center gap-3 px-4 py-2 sm:px-5">
            <a href={`/jobs/${jobId}/area/${placePath(place)}`} className="flex min-w-0 flex-1 flex-col hover:underline">
              <span className="font-semibold">{place.name}</span>
              <span className="truncate text-sm text-muted-foreground">{place.things.join(", ")}</span>
            </a>
            {canMove && (
              <a href={`/jobs/${jobId}/move/${placePath(place)}`} className={cn(buttonVariants({ variant: "outline" }), "shrink-0")}>
                Move to…
              </a>
            )}
          </div>
        ))}
      </List>
    </section>
  );
}

/**
 * The Details card's lines: a little tighter than other lists (10px in, on
 * top of rowLines' 6px), with the lines between rows lined up with the text.
 */
const detailLines = cn(rowLines, "[&>*+*]:before:inset-x-2.5 sm:[&>*+*]:before:inset-x-2.5");

/** Google Maps with the address filled in: opens the Maps app on a phone, the website on a computer. */
const mapsHref = (address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;

/**
 * The job's Details card: one line each with an icon in place of a label
 * (docs/stage-2-projects.md "Job page layout").
 */
// At least as tall as the small cards (60px), like the Site page's Details.
function JobDetails({ address, client, started, covers }: { address: string; client: { name: string; href?: string } | null; started: string; covers: string | null }) {
  return (
    <section className="flex min-h-15 flex-col justify-center overflow-hidden rounded-xl bg-card" aria-label="Details">
      <ul className={detailLines}>
        {/* Tap to copy the address (Directions is a quick button). */}
        <CopyAddressLine address={address} />
        {client && (
          <DetailLine icon="user" label="Client" href={client.href}>
            {client.name}
          </DetailLine>
        )}
        <DetailLine icon="calendar" label="Started">
          Started {started}
        </DetailLine>
        {covers && (
          <DetailLine icon="layers" label="Covers">
            {covers}
          </DetailLine>
        )}
      </ul>
    </section>
  );
}

function DetailLine({ icon, label, href, children }: { icon: string; label: string; href?: string; children: ReactNode }) {
  const inside = (
    <>
      <Icon name={icon} className="size-5 shrink-0 text-primary" />
      <span className="sr-only">{label}: </span>
      <span className="min-w-0 flex-1 font-medium">{children}</span>
      {href && <Icon name="chevron-right" className="size-4 shrink-0 text-muted-foreground" />}
    </>
  );
  const lineClass = "flex min-h-touch items-center gap-3 rounded-lg px-2.5 py-2.5";
  return (
    <li>
      {href ? (
        <a href={href} className={cn(lineClass, "hover:bg-hover")}>
          {inside}
        </a>
      ) : (
        <div className={lineClass}>{inside}</div>
      )}
    </li>
  );
}

function coversText(covers: { buildingId: string; levelId: string | null }[], site: SiteStructure): string {
  return site.buildings
    .map((building) => {
      const mine = covers.filter((cover) => cover.buildingId === building.id);
      if (!mine.length) return null;
      if (mine.some((cover) => !cover.levelId)) return `${building.name} (whole building)`;
      const names = building.levels.filter((level) => mine.some((cover) => cover.levelId === level.id)).map((level) => level.shortName);
      return `${building.name}: ${names.join(", ")}`;
    })
    .filter(Boolean)
    .join("; ");
}

/** What the client picker on job forms may do: see the list, add to it. */
const clientAccess = (ctx: RequestContext) => ({ canPick: can(ctx, "clients.view"), canAdd: can(ctx, "clients.add") });

export const pages: BlockPages = {
  "": async ({ ctx, params: [jobId, sub, buildingId, levelId], panels }) => {
    if (!jobId) {
      if (!can(ctx, "projects.view")) return <Alert variant="error">You don't have permission to see jobs.</Alert>;
      const table = await jobsTable(ctx);
      return (
        <>
          <JobsTable
            rows={table.rows.map((row) => ({ ...row, startedAt: row.startedAt.toISOString(), archived: !!row.archivedAt }))}
            columns={table.columns}
            showStorage={table.showStorage}
            canCreate={can(ctx, "projects.create")}
            filterGroups={table.filters}
            scope={ctx.companyId ?? ""}
          />
        </>
      );
    }
    if (sub === "settings") {
      const job = await getProject(ctx, jobId);
      const canEdit = job.isHost && can(ctx, "projects.edit");
      // Storage: what each Block keeps on disk for this job (docs/stage-2-projects.md "Job storage").
      const seesStorage = can(ctx, "projects.complete");
      if (!canEdit && !seesStorage) return <Alert variant="error">You don't have permission to change this job.</Alert>;
      const seesClients = can(ctx, "clients.view");
      const [client, sources, storage, settingsPanels, places] = await Promise.all([
        canEdit && job.clientId && seesClients ? getClient(ctx, job.clientId) : null,
        canEdit && seesClients ? listLeadSources(ctx, true) : null,
        seesStorage ? jobStorage(ctx, job.id) : null,
        // Other Blocks' cards for the job (Quotes: the job's materials markup).
        canEdit ? panels("job.settings", { job: { id: job.id, name: job.name, status: job.status, archived: !!job.archivedAt } }) : null,
        // What's on each floor, so taking one off Covers can offer to move it first.
        canEdit ? jobPlaces(ctx, job.id) : null,
      ]);
      return (
        <>
          <PageHeader
            title="Job settings"
            meta={
              <a href={`/jobs/${job.id}`} className="inline-flex items-center gap-1 hover:underline">
                <ArrowLeft className="size-3.5" /> {job.name}
              </a>
            }
          />
          <Stack>
            {canEdit && (
              <JobSettings
                job={{
                  id: job.id,
                  name: job.name,
                  client: job.clientId ? (client ?? { id: job.clientId, name: job.clientName ?? "Client" }) : null,
                  leadSourceId: job.leadSourceId,
                  jobNumber: job.jobNumber,
                  covers: job.covers,
                  archived: !!job.archivedAt,
                }}
                places={places?.places ?? []}
                site={job.site}
                clients={clientAccess(ctx)}
                leadSources={
                  sources && {
                    options: sources.filter((source) => !source.hidden || source.id === job.leadSourceId).map((source) => ({ id: source.id, name: source.name })),
                    clientSource: client?.leadSource?.name ?? null,
                  }
                }
              />
            )}
            {settingsPanels}
            {storage && <JobStorage storage={storage} />}
            {/* Owners only, and only an empty job set up by mistake (docs/stage-2-projects.md "Deleting a job"); draft and voided quotes go with it. Old Quoting jobs go with their quote. */}
            {job.isHost && can(ctx, "projects.delete") && job.status !== "QUOTING" && <DeleteJob jobId={job.id} jobName={job.name} jobNumber={job.jobNumber} />}
          </Stack>
        </>
      );
    }
    if (sub === "move") {
      const job = await getProject(ctx, jobId);
      if (!job.isHost || !can(ctx, "projects.edit")) return <Alert variant="error">You don't have permission to move this job.</Alert>;
      if (job.archivedAt) return <Alert variant="error">Restore this job before moving it.</Alert>;
      const { places } = await jobPlaces(ctx, job.id);
      return (
        <>
          <PageHeader
            title="Move to another floor"
            meta={
              <a href={`/jobs/${job.id}/settings`} className="inline-flex items-center gap-1 hover:underline">
                <ArrowLeft className="size-3.5" /> {job.name}
              </a>
            }
          />
          <MoveArea job={{ id: job.id, name: job.name }} places={places} buildings={pickable(job.site.buildings, job.covers)} startFrom={buildingId ? { buildingId, levelId: levelId ?? null } : null} />
        </>
      );
    }
    if (sub === "area" && buildingId) return <JobPage ctx={ctx} jobId={jobId} want={{ buildingId, levelId: levelId ?? null }} panels={panels} />;
    return <JobPage ctx={ctx} jobId={jobId} want={null} panels={panels} />;
  },

  site: async ({ ctx, params: [siteId, buildingId, levelId, mode], panels }) => {
    if (!siteId) redirect("/sites");
    if (buildingId === "resume") redirect(await resumeOnSite(ctx, siteId));
    if (buildingId && levelId) return <LevelPage ctx={ctx} siteId={siteId} buildingId={buildingId} levelId={levelId} all={mode === "all"} panels={panels} />;
    if (buildingId) return <BuildingPage ctx={ctx} siteId={siteId} buildingId={buildingId} panels={panels} />;
    return <SitePage ctx={ctx} siteId={siteId} />;
  },

  // /jobs/new, /jobs/new/<site>, or /jobs/new/<site>/<building>[/<level>] (from an empty floor).
  new: async ({ ctx, params: [siteId, buildingId, levelId] }) => {
    if (!can(ctx, "projects.create")) return <Alert variant="error">You don't have permission to start jobs.</Alert>;
    const site = siteId ? await getSite(ctx, siteId) : null;
    const building = buildingId ? site?.buildings.find((candidate) => candidate.id === buildingId) : undefined;
    const level = levelId ? building?.levels.find((candidate) => candidate.id === levelId) : undefined;
    const cover = building ? { buildingId: building.id, levelId: level?.id ?? null } : undefined;
    return <NewJobForm site={site} cover={cover} clients={clientAccess(ctx)} nextJobNumber={await previewNextJobNumber(ctx)} />;
  },

  search: () => <JumpTo />,
};


export { homeWidgets } from "./HomeWidgets";

export const panels: BlockPanels = {
  // On a client's page: their active jobs, and the last few finished.
  "client.page": async (props) => {
    const { ctx, clientIds, clientName } = props as typeof props & ClientPagePanelProps;
    if (!can(ctx, "projects.view")) return null;
    const { active, earlier, earlierCount } = await jobsForClient(ctx, clientIds);
    if (!active.length && !earlier.length) return null;
    return (
      <>
        <JobRows ctx={ctx} title={`Active jobs (${active.length})`} jobs={active} empty={`No active jobs for ${clientName}.`} showSite />
        {earlier.length > 0 && <JobRows ctx={ctx} title={earlierCount > earlier.length ? `Earlier jobs (latest ${earlier.length} of ${earlierCount})` : "Earlier jobs"} jobs={earlier} showSite />}
      </>
    );
  },
};

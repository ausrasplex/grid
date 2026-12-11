// Photos pages and the panel it puts on job pages.
//   /photos/capture            the centre button's "Take a photo"
//   /photos/job/<job>[/<b>/<l>] a job's photos and notes (the full feed)
//   /photos/report/<job>       printable before/after report
//   panel "job.area"             the Photos & notes card on a job page (only once there's something)
//   panel "job.addmore"          "+ Photos" in the job page's Add more card, while there's nothing
//   panel "job.quick"            the job page's Photo and Note buttons
//   panel "plans.viewer"         photo pins on a plan sheet (4b)
//   panel "shell.background"     sends photos saved on the phone, whichever page you're on

import { can, forbidden, notFound } from "@grid/core";
import { db, getStorageSettings } from "@grid/db";
import { AddMoreChip, CardLink, Icon, PageHeader, QuickTile, buttonVariants, cn, type BlockPages, type BlockPanels, type PlanViewerPanelProps } from "@grid/ui";
import { ArrowLeft, Camera, StickyNote } from "lucide-react";
import { getProject, myActiveJobs, onSiteNow, type JobAreaPanelProps, type JobQuickPanelProps } from "@grid/block-projects";
import { feed, feedSummary, listDeleted, pinsForSheet, type PhotoItem } from "../service";
import { DeletedList, type DeletedRowJson } from "./DeletedList";
import { Capture } from "./Capture";
import { OutboxRunner } from "./OutboxRunner";
import { JobFeed, type Feed } from "./JobFeed";
import { PhotoPins, type PinJson } from "./PhotoPins";
import { Report } from "./Report";
import { areaLabel } from "./areas";

/**
 * "+N" over the last photo in the card's row, for the photos that don't fit:
 * the 4th on a phone, the 6th on a tablet, the 8th on a wide screen.
 */
function MorePhotos({ index, total }: { index: number; total: number }) {
  const lastOnScreen = [
    { shown: 4, className: "flex sm:hidden" },
    { shown: 6, className: "hidden sm:flex xl:hidden" },
    { shown: 8, className: "hidden xl:flex" },
  ].find((screen) => screen.shown === index + 1);
  if (!lastOnScreen || total <= lastOnScreen.shown) return null;
  const more = total - lastOnScreen.shown;
  return (
    <span className={cn("absolute inset-0 items-center justify-center bg-black/60 text-lg font-semibold text-white", lastOnScreen.className)} aria-label={`${more} more photo${more === 1 ? "" : "s"}`}>
      +{more}
    </span>
  );
}

/** The job's Photos & notes page, for the area you're in (or the whole job). */
const jobPhotosHref = (jobId: string, area: { buildingId: string; levelId: string | null } | null) =>
  `/photos/job/${jobId}${area ? `/${area.buildingId}${area.levelId ? `/${area.levelId}` : ""}` : ""}`;

/** Dates → strings, the way they reach a client component anyway. */
const json = <T,>(value: unknown): T => JSON.parse(JSON.stringify(value)) as T;

export const pages: BlockPages = {
  // /photos/capture[/<job>]: the job you're on (or the one given: the job page's Photo button).
  capture: async ({ ctx, params: [givenJobId] }) => {
    const [now, jobs] = await Promise.all([onSiteNow(ctx), myActiveJobs(ctx, 30)]);
    const jobId = givenJobId ?? (now.state === "here" ? now.job.id : now.next?.job.id) ?? jobs[0]?.id;
    if (!jobId) return <Capture job={null} areas={[]} lastArea={null} jobs={[]} />;
    const job = await getProject(ctx, jobId);
    const options = jobs.map((job) => ({ id: job.id, name: job.name, meta: job.siteName }));
    if (!options.some((option) => option.id === job.id)) options.unshift({ id: job.id, name: job.name, meta: job.siteName });
    return <Capture job={{ id: job.id, name: job.name, meta: job.siteName }} areas={job.areas} lastArea={job.lastArea} jobs={options} />;
  },

  // A job's photos and notes: /photos/job/<job>[/<building>[/<level>]].
  job: async ({ ctx, params: [jobId, buildingId, levelId] }) => {
    if (!jobId) throw notFound();
    if (!can(ctx, "photos.view")) throw forbidden("You don't have permission to see photos.");
    const job = await getProject(ctx, jobId);
    // A work area, or a floor the job no longer covers that still has photos on it ("Outside current areas").
    const area = buildingId ? (job.areas.find((entry) => entry.buildingId === buildingId && (entry.levelId ?? null) === (levelId ?? null)) ?? offJobArea(job.site, buildingId, levelId ?? null)) : null;
    const initial = await feed(ctx, job.id, area ? { buildingId: area.buildingId, levelId: area.levelId } : {});
    const backHref = area ? `/jobs/${job.id}/area/${area.buildingId}${area.levelId ? `/${area.levelId}` : ""}` : `/jobs/${job.id}`;
    return (
      <>
        <PageHeader
          title="Photos & notes"
          meta={
            <a href={backHref} className="inline-flex items-center gap-1 hover:underline">
              <ArrowLeft className="size-3.5" /> {job.name}
            </a>
          }
          actions={
            // With the Reports Block on, Report opens the job's saved reports (docs/reports-block.md).
            <a href={ctx.enabledBlocks.has("reports") && can(ctx, "reports.view") ? `/reports/job/${job.id}` : `/photos/report/${job.id}`} aria-label="Report" title="Report" className={cn(buttonVariants({ variant: "outline" }), "size-touch px-0 sm:w-auto sm:px-4")}>
              <Icon name="file" />
              <span className="hidden sm:inline">Report</span>
            </a>
          }
        />
        <JobFeed
          job={{ id: job.id, name: job.name, status: job.status }}
          areas={job.areas}
          area={area}
          initial={json<Feed>(initial)}
          canAdd={can(ctx, "photos.add")}
          canManage={can(ctx, "photos.manage")}
          userId={ctx.userId}
        />
      </>
    );
  },

  report: async ({ ctx, params: [jobId] }) => {
    if (!jobId) throw notFound();
    const job = await getProject(ctx, jobId);
    const { items } = await feed(ctx, jobId);
    const company = ctx.companyId ? await db.company.findUnique({ where: { id: ctx.companyId }, select: { name: true } }) : null;
    return (
      <Report
        job={{ id: job.id, name: job.name, jobNumber: job.jobNumber, clientName: job.clientName, address: job.site.address, company: company?.name ?? "" }}
        areas={job.areas}
        photos={items.filter((item): item is PhotoItem => item.kind === "photo")}
      />
    );
  },
};

export const panels: BlockPanels = {
  // Sends photos saved on the phone from every page, not just the Photos pages.
  "shell.background": ({ ctx }) => (can(ctx, "photos.add") ? <OutboxRunner /> : null),
  // Photo pins on a plan sheet.
  "plans.viewer": async (props) => {
    const { ctx, sheet, jobName } = props as typeof props & PlanViewerPanelProps;
    if (!can(ctx, "photos.view")) return null;
    const pins = await pinsForSheet(ctx, sheet.projectId, sheet.id);
    return <PhotoPins projectId={sheet.projectId} jobName={jobName} initial={json<PinJson[]>(pins)} canAdd={can(ctx, "photos.add")} />;
  },

  // Settings › Storage: Recently deleted photos and notes (managers).
  "storage.deleted": async ({ ctx }) => {
    if (!can(ctx, "photos.manage")) return null;
    const [rows, settings] = await Promise.all([listDeleted(ctx), getStorageSettings()]);
    return <DeletedList initial={json<DeletedRowJson[]>(rows)} days={settings.deletedDays} />;
  },

  // The job page's Photos & notes card: counts and the newest few photos,
  // opening the full feed on its own page so a long feed doesn't stretch the job.
  // The job page's quick buttons: Photo (camera, filed against this job) and Note.
  "job.quick": async (props) => {
    const { ctx, job } = props as typeof props & JobQuickPanelProps;
    if (!can(ctx, "photos.add") || job.status !== "ACTIVE") return null;
    return (
      <>
        <QuickTile href={`/photos/capture/${job.id}`} icon={<Camera aria-hidden />} label="Photo" />
        <QuickTile href={`/photos/job/${job.id}?note=1`} icon={<StickyNote aria-hidden />} label="Note" />
      </>
    );
  },

  // No photos or notes yet on the job (or this level): "+ Photos" in the Add more card.
  "job.addmore": async (props) => {
    const { ctx, job, area } = props as typeof props & JobAreaPanelProps;
    if (!can(ctx, "photos.view") || !can(ctx, "photos.add") || job.status !== "ACTIVE") return null;
    const summary = await feedSummary(ctx, job.id, { ...(area ? { buildingId: area.buildingId, levelId: area.levelId } : {}), latest: 0 });
    if (summary.photos || summary.notes) return null;
    return <AddMoreChip href={jobPhotosHref(job.id, area)} label="Photos" />;
  },

  "job.area": async (props) => {
    const { ctx, job, area, areas } = props as typeof props & JobAreaPanelProps;
    if (!can(ctx, "photos.view")) return null;
    const summary = await feedSummary(ctx, job.id, { ...(area ? { buildingId: area.buildingId, levelId: area.levelId } : {}), latest: 8 });
    // Nothing yet: no card (the Add more card has "+ Photos").
    if (!summary.photos && !summary.notes) return null;
    const counts = [
      summary.photos ? `${summary.photos} photo${summary.photos === 1 ? "" : "s"}` : null,
      summary.notes ? `${summary.notes} note${summary.notes === 1 ? "" : "s"}` : null,
    ].filter(Boolean).join(" · ");
    const areaName = area && areas.length > 1 ? areaLabel(areas, area.buildingId, area.levelId) : null;
    return (
      <section className="overflow-hidden rounded-xl bg-card" aria-label="Photos and notes">
        <CardLink href={jobPhotosHref(job.id, area)} icon={<Camera className="size-5 text-primary" />} title="Photos & notes" description={counts} />
        {summary.latest.length > 0 && (
          // One row only, whatever the width: 4 on a phone, 6 on a tablet, 8 on a wide screen.
          <a href={jobPhotosHref(job.id, area)} className="grid grid-cols-4 gap-1 px-4 pb-3 sm:grid-cols-6 xl:grid-cols-8" aria-label="Open photos and notes">
            {summary.latest.map((photo, index) => (
              <span key={photo.id} className={cn("relative aspect-square overflow-hidden rounded-md bg-muted", index >= 4 && "hidden sm:block", index >= 6 && "sm:hidden xl:block")}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/files/${photo.fileId}?v=thumb`} alt="" loading="lazy" className="size-full object-cover" />
                {/* The last photo in the row says how many more there are: "+5". */}
                <MorePhotos index={index} total={summary.photos} />
              </span>
            ))}
          </a>
        )}
        {areaName && <p className="border-t px-4 py-2 text-xs text-muted-foreground">On {areaName}</p>}
      </section>
    );
  },
};

/** A floor of the job's site that isn't one of its work areas (taken off Covers with photos still on it). */
function offJobArea(site: { buildings: { id: string; name: string; levels: { id: string; label: string; shortName: string }[] }[] }, buildingId: string, levelId: string | null) {
  const building = site.buildings.find((candidate) => candidate.id === buildingId);
  if (!building) return null;
  const level = levelId ? building.levels.find((candidate) => candidate.id === levelId) : undefined;
  if (levelId && !level) return null;
  return { buildingId: building.id, buildingName: building.name, levelId: level?.id ?? null, levelName: level?.label ?? null, shortName: level?.shortName ?? null };
}

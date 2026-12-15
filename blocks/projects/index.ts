// Public API for blocks that depend on "projects" (photos, plans, quotes…).
export { jobsToPurge, restoreQuotingJob } from "./delete";
// The Jobs table's filter groups (Client, Suburb, Assigned to, Lead source…), shared with the Quotes list.
export { jobFilterGroups } from "./filters";
export {
  getProject,
  createProject,
  stageWord,
  jobWorkStarted,
  openOldQuotingJob,
  setProjectStatus,
  type JobStage,
  canSeeJob,
  activeVisibleJobs,
  jobLabelsForSystem,
  jobsAt,
  myActiveJobs,
  activeJobCounts,
  onSiteNow,
  resumeOnSite,
  recordArea,
  areasOf,
  covers,
  search,
  isJobArchived,
  archivedJobIds,
  scheduleJobs,
  secondStatuses,
  withSecondStatus,
  type ScheduleJob,
  type JobView,
  type JobSummary,
  type Area,
  type SearchResult,
} from "./service";

/** What a block's "job.top" panel receives: the top of a job page, for the whole job (the checklist). */
export interface JobTopPanelProps {
  job: { id: string; name: string; status: string; archived: boolean };
}

/**
 * What a block's "job.money" panel receives: the same as "job.top". It shows
 * after the job's link cards (the quote, or Attach a quote PDF).
 */
export type JobMoneyPanelProps = JobTopPanelProps;

/**
 * What a block's "job.settings" panel receives (a card on Job settings, under
 * the job's details, like Quotes' materials markup): the same as "job.top".
 */
export type JobSettingsPanelProps = JobTopPanelProps;

/** What a block's "job.quick" panel receives (the quick buttons under the job header: QuickTile from @grid/ui): the same as "job.top". */
export type JobQuickPanelProps = JobTopPanelProps;

/**
 * What a block's "job.addmore" panel receives: the same as "job.area". A
 * Block with nothing on the job yet returns an AddMoreChip ("+ Plans") for
 * the Add more card instead of an empty card in "job.area".
 */
export type JobAddMorePanelProps = JobAreaPanelProps;

/** What a block's "job.actions" panel receives (full-width buttons just above Finish job): the same as "job.top". */
export type JobActionsPanelProps = JobTopPanelProps;

/** What a block's "job.visits" panel receives (Scheduling's visits, right under the Details): the same as "job.top". */
export type JobVisitsPanelProps = JobTopPanelProps;

/** What a block's "job.area" panel receives (photos, plans… on a job page). */
export interface JobAreaPanelProps {
  job: { id: string; name: string; status: "ACTIVE" | "COMPLETED" | "QUOTING" | "NOT_WON"; siteId: string };
  /** The work area being viewed, or null for the whole job. */
  area: import("./service").Area | null;
  areas: import("./service").Area[];
  singleArea: boolean;
}

/**
 * Props for the "place.start" panel slot: the section on an empty building
 * or floor ("Nothing here yet: Add job / Add quote"). Other Blocks add their
 * own start button for this exact place (Quotes adds "Add quote").
 */
export interface PlaceStartPanelProps {
  siteId: string;
  buildingId: string;
  /** A floor, or null for the whole building. */
  levelId: string | null;
  /** "Level 3 · Building A", or "Building A". */
  place: string;
}

/** Event payloads. */
export interface ProjectEvent {
  projectId: string;
  siteId: string;
}

/**
 * "projects.deleted" (an empty job went to Recently deleted) and
 * "projects.putBack" (it came back out): `deletedAt` is when it was deleted,
 * so a Block can send its own things along with it and bring back the same ones.
 */
export interface ProjectDeletedEvent {
  projectId: string;
  /** ISO time. */
  deletedAt: string;
}

/** "projects.archived" and "projects.restored" (phase 2e): drop or redraw your viewing copies for the job. */
export interface ProjectArchiveEvent extends ProjectEvent {
  companyId: string;
}

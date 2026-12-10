-- Job first, then quote (docs/stage-2-projects.md "Job first, then quote"):
-- an active job's stage before the work starts, "NEW" or "QUOTED". Jobs that
-- already exist are left null (Active). Old Quoting jobs and quotes with no
-- job are moved onto ordinary jobs when the server starts (blocks/quotes/onto-jobs.ts).
ALTER TABLE "Project" ADD COLUMN     "stage" TEXT;

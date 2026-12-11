// The Reports card on a job (docs/reports-block.md "On the job"), laid out
// like the Quote card: the title and + on top, the job's reports listed
// underneath once there are some.
import { ClipboardList, Plus } from "lucide-react";
import { Button, List, cn } from "@grid/ui";
import { StatusChip, dayLabel } from "./shared";

export interface JobReportJson {
  id: string;
  number: string;
  title: string;
  reportDate: string;
  status: "DRAFT" | "ISSUED";
  revision: string | null;
  itemCount: number;
}

export function JobReports({ jobId, reports, canCreate }: { jobId: string; reports: JobReportJson[]; canCreate: boolean }) {
  return (
    <section className="overflow-hidden rounded-xl bg-card" aria-label="Reports">
      {/* Same 60px row as the Quote card: the 44px button with 8px above and below. */}
      <div className={cn("flex min-h-15 items-center gap-3 px-4 sm:px-5", canCreate ? "py-2" : "py-3")}>
        <ClipboardList className="size-5 text-primary" aria-hidden />
        <span className="min-w-0 flex-1">
          <a href={`/reports/job/${jobId}`} className="block font-semibold hover:underline">
            Reports
          </a>
          {reports.length === 0 && <span className="block truncate text-sm text-muted-foreground">No reports yet</span>}
        </span>
        {canCreate && (
          <Button size="icon" variant="outline" aria-label="New report" title="New report" asChild>
            <a href={`/reports/job/${jobId}/new`}>
              <Plus />
            </a>
          </Button>
        )}
      </div>
      {reports.length > 0 && (
        <List>
          {reports.map((report) => (
            <li key={report.id}>
              <a href={`/reports/${report.id}`} className="flex min-h-touch-lg items-center gap-3 px-4 py-3 hover:bg-hover active:bg-hover sm:px-5">
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="shrink-0 font-semibold">{report.number}</span>
                    <StatusChip status={report.status} />
                    {report.revision && <span className="text-xs text-muted-foreground">Rev {report.revision}</span>}
                  </span>
                  <span className="block truncate text-sm text-muted-foreground">{report.title}</span>
                </span>
                <span className="shrink-0 text-right text-sm text-muted-foreground">
                  <span className="block">{dayLabel(report.reportDate)}</span>
                  <span className="block">
                    {report.itemCount} item{report.itemCount === 1 ? "" : "s"}
                  </span>
                </span>
              </a>
            </li>
          ))}
        </List>
      )}
    </section>
  );
}

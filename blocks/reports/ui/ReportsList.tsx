"use client";

// A job's reports (docs/reports-block.md): newest first, each opening its
// own page. New report asks for a title and a date, then opens it.
import { useState } from "react";
import { Plus } from "lucide-react";
import { ActionButton, Alert, Button, EmptyState, Field, Section, Sheet, SheetContent, api, rowLines, useAction } from "@grid/ui";
import { StatusChip, dayLabel } from "./shared";

export interface ReportListJson {
  id: string;
  number: string;
  title: string;
  reportDate: string;
  status: "DRAFT" | "ISSUED";
  revision: string | null;
  itemCount: number;
  preparedByName: string;
}

const todayText = () => new Date().toLocaleDateString("en-CA");

export function ReportsList({ jobId, initial, canEdit }: { jobId: string; initial: ReportListJson[]; canEdit: boolean }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [reportDate, setReportDate] = useState(todayText);
  const action = useAction();

  const create = () =>
    action.run(async () => {
      const created = await api<{ id: string }>(`/reports/jobs/${jobId}`, { body: { title, reportDate } });
      window.location.href = `/reports/${created.id}`;
    });

  return (
    <>
      {canEdit && (
        <div className="mb-4 flex justify-end">
          <ActionButton icon={<Plus />} label="New report" onClick={() => setOpen(true)} />
        </div>
      )}
      {initial.length === 0 ? (
        <EmptyState title="No reports on this job yet" action={canEdit ? <Button onClick={() => setOpen(true)}>New report</Button> : undefined}>
          A report lists each issue with its photos, how bad it is, where it is and the Standards it breaks.
        </EmptyState>
      ) : (
        <Section flush>
          <ul className={rowLines}>
            {initial.map((report) => (
              <li key={report.id}>
                <a href={`/reports/${report.id}`} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-hover sm:px-5">
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="font-semibold break-words">
                      <span className="text-muted-foreground">{report.number}</span> {report.title}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {[dayLabel(report.reportDate), `${report.itemCount} item${report.itemCount === 1 ? "" : "s"}`, report.preparedByName].join(" · ")}
                    </span>
                  </span>
                  <StatusChip status={report.status} revision={report.revision} />
                </a>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          title="New report"
          description="You can change these later."
          footer={
            <Button size="lg" className="w-full" disabled={!title.trim() || !reportDate || action.busy} onClick={() => void create()}>
              Start report
            </Button>
          }
        >
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (title.trim()) void create();
            }}
          >
            <Field label="Title" placeholder="e.g. Electrical defect report – Unit 4" value={title} autoFocus onChange={(event) => setTitle(event.target.value)} />
            <Field label="Date" type="date" value={reportDate} onChange={(event) => setReportDate(event.target.value)} hint="The day of the inspection." />
            <Alert variant="error">{action.error}</Alert>
          </form>
        </SheetContent>
      </Sheet>
    </>
  );
}

"use client";

// One report (docs/reports-block.md): its details, the Standards for the
// whole report, and its items. Each item opens in a sheet: Title (chips or
// typed), Severity, Location (area and room), Notes, Photos and Standards.
// Make a quote turns picked items into lines to price.
import { useMemo, useState } from "react";
import type { PlaceholderValues } from "@grid/block-templates/types";
import { ArrowUp, Camera, Check, FileText, ImagePlus, Mail, Plus, Send, Trash2, X } from "lucide-react";
import {
  ActionButton,
  Alert,
  Badge,
  Button,
  EmptyState,
  Field,
  FormActions,
  Icon,
  PageHeader,
  SearchInput,
  Segmented,
  SelectField,
  Section,
  Sheet,
  SheetContent,
  Stack,
  Switch,
  SwitchText,
  api,
  buttonVariants,
  cn,
  rowLines,
  useAction,
} from "@grid/ui";
import { EmailTrail, type TrackedEmailJson } from "@grid/block-sending/trail";
import type { ReportQuoteJson } from "../quoting";
import type { ReportItemJson, ReportJson, ReportSectionJson, StandardRefJson } from "../service";
import type { SeverityJson, StandardJson, TitleJson } from "./ReportSettings";
import { fillReportText, itemTextValues, reportTextValues, type ReportTextFacts } from "../text-placeholders";
import { PlaceholderPreview, PlaceholderTextBox } from "./PlaceholderText";
import { SeverityTag, StatusChip, TextBox, dayLabel } from "./shared";
import { SignaturePicker } from "@grid/block-templates/signature-picker";

export interface JobPhotoJson {
  id: string;
  fileId: string;
  caption: string | null;
  tag: "NONE" | "BEFORE" | "AFTER";
  at: string;
  buildingId: string | null;
  levelId: string | null;
}

interface Area {
  buildingId: string;
  buildingName: string;
  levelId: string | null;
  levelName: string | null;
}

interface Props {
  initial: ReportJson;
  job: { id: string; name: string };
  areas: Area[];
  titles: TitleJson[];
  severities: SeverityJson[];
  standards: StandardJson[];
  rooms: string[];
  photos: JobPhotoJson[];
  quotes: ReportQuoteJson[];
  canEdit: boolean;
  canSaveTitles: boolean;
  canDelete: boolean;
  canTakePhotos: boolean;
  canQuote: boolean;
  /** A Standards Block is on: only then do reports have Standards (decided 11 Dec 2026). */
  hasLibrary: boolean;
  /** What {placeholders} in the report's words are made from (docs/reports-block.md "Placeholders"). */
  textFacts: ReportTextFacts;
  /** Where each Standards Block reference opens (docs/standards-block.md). */
  libraryLinks: Record<string, string>;
  /** Titles to offer for a new Section: the business's used ones, then Attendance, Scope, Findings… */
  sectionTitles: string[];
  /** Send it (reports.issue). */
  canSend: boolean;
  /** Edit a sent report as a new revision (reports.edit, job not archived). */
  canReopen: boolean;
  emailReady: boolean;
  clientEmail: string;
  /** Emails to the client about it, and when they were opened. */
  emails: TrackedEmailJson[];
  /** The preparer's own Wallet licences (only they can pick one), or null for anyone else. */
  licences: { id: string; label: string }[] | null;
  templates: { id: string; name: string; isDefault: boolean }[];
}

const areaKey = (buildingId: string | null, levelId: string | null) => (buildingId ? `${buildingId}:${levelId ?? ""}` : "");

/** "AS/NZS 3000:2018 Cl 3.7.2 – RCD protection" */
function referenceText(reference: Pick<StandardRefJson, "name" | "clause" | "clauseHeading">): string {
  const clause = reference.clause?.trim() ? (/^\d/.test(reference.clause.trim()) ? `Cl ${reference.clause.trim()}` : reference.clause.trim()) : null;
  const main = [reference.name, clause].filter(Boolean).join(" ");
  return reference.clauseHeading ? `${main} – ${reference.clauseHeading}` : main;
}

type ItemValuesFor = (fields: { number: number; title: string; severity: string | null; buildingId: string | null; levelId: string | null; room: string | null; photoCount: number }) => PlaceholderValues;

export function ReportEditor(props: Props) {
  const { job, areas, canEdit } = props;
  const [report, setReport] = useState(props.initial);
  // Follows the report as it's edited: {date}, {report_title}, {items_list}.
  const baseValues = useMemo(
    () => reportTextValues({ ...props.textFacts, report: { ...props.textFacts.report, title: report.title, day: report.reportDate, itemTitles: report.items.map((item) => item.title) }, preparedBy: { ...props.textFacts.preparedBy, licence: report.licenceLabel } }),
    [props.textFacts, report],
  );
  const [itemSheet, setItemSheet] = useState<{ item: ReportItemJson | null } | null>(null);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [quotes, setQuotes] = useState(props.quotes);
  const [titles, setTitles] = useState(props.titles);
  const action = useAction();

  const multiBuilding = new Set(areas.map((area) => area.buildingId)).size > 1;
  const areaName = (buildingId: string | null, levelId: string | null) => {
    if (!buildingId) return null;
    const area = areas.find((entry) => entry.buildingId === buildingId && (entry.levelId ?? null) === (levelId ?? null)) ?? areas.find((entry) => entry.buildingId === buildingId);
    if (!area) return null;
    if (levelId && area.levelId === levelId) return multiBuilding ? `${area.buildingName} · ${area.levelName}` : area.levelName;
    return area.buildingName;
  };

  // An item's {placeholders}: {room}, {severity}, {item_number}… on top of the report's.
  const itemValues: ItemValuesFor = (fields) => {
    const building = fields.buildingId ? areas.find((entry) => entry.buildingId === fields.buildingId) : undefined;
    const level = fields.levelId ? areas.find((entry) => entry.buildingId === fields.buildingId && entry.levelId === fields.levelId) : undefined;
    const location = [areaName(fields.buildingId, fields.levelId), fields.room].filter(Boolean).join(" · ") || null;
    return { ...itemTextValues(baseValues, { ...fields, building: building?.buildingName ?? null, level: level?.levelName ?? null, location }), items_list: itemsList };
  };
  const valuesOf = (item: ReportItemJson, index: number) =>
    itemValues({ number: index + 1, title: item.title, severity: item.severity?.name ?? null, buildingId: item.buildingId, levelId: item.levelId, room: item.room, photoCount: item.photos.length });
  // {items_list} with each item's own placeholders filled ({room} in a title), as on the PDF.
  let itemsList: string | null = null;
  const filledTitles = report.items.map((item, index) => fillReportText(item.title, valuesOf(item, index)));
  itemsList = filledTitles.length ? filledTitles.map((title, index) => `${index + 1}. ${title}`).join("\n") : null;
  const fillValues: PlaceholderValues = { ...baseValues, items_list: itemsList };

  const reload = () => action.run(async () => setReport(await api<ReportJson>(`/reports/${report.id}`)));

  const moveUp = (index: number) =>
    action.run(async () => {
      const ids = report.items.map((item) => item.id);
      [ids[index - 1], ids[index]] = [ids[index]!, ids[index - 1]!];
      setReport(await api<ReportJson>(`/reports/${report.id}/items/order`, { method: "PUT", body: { ids } }));
    });

  const draft = report.status === "DRAFT";
  const nextLetter = String.fromCharCode(65 + report.revisionNumber);
  const [sending, setSending] = useState(false);
  const [emailing, setEmailing] = useState(false);
  const canSendNow = draft && (report.items.length > 0 || report.sections.length > 0);
  const latest = report.sentVersions[0];

  return (
    <>
      {/* Laid out like a quote: the title, the number and status, then Job and PDF on the right. */}
      <PageHeader
        title={fillReportText(report.title, fillValues) || "Report"}
        meta={
          <span className="flex flex-wrap items-center gap-2">
            <span>{report.number}</span>
            <StatusChip status={report.status} />
            {report.revision && <span className="text-xs text-muted-foreground">Rev {report.revision}</span>}
          </span>
        }
        actions={
          <>
            <Button variant="outline" asChild>
              <a href={`/jobs/${job.id}`} aria-label="Open the job" title="Open the job">
                <Icon name="job" />
                <span className="hidden sm:inline">Job</span>
              </a>
            </Button>
            <Button variant="outline" asChild>
              <a href={`/reports/${report.id}/pdf`}>
                <FileText />
                <span className="hidden sm:inline">{draft ? "Preview PDF" : "PDF"}</span>
              </a>
            </Button>
          </>
        }
      />
    <Stack>
      {!draft && latest && (
        <Section>
          <div className="flex flex-col gap-3">
            <p>
              Rev {latest.revision} sent {dayLabel(latest.sentAt.slice(0, 10))}
              {latest.sentTo ? ` to ${latest.sentTo}` : " (sent by you)"}. It&apos;s kept as it was sent and won&apos;t change.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              {props.canSend && (
                <Button variant="outline" onClick={() => setEmailing(true)}>
                  <Mail /> Email it
                </Button>
              )}
              {props.canReopen && (
                <Button
                  variant="outline"
                  disabled={action.busy}
                  onClick={() =>
                    void action.run(async () => {
                      await api(`/reports/${report.id}/reopen`, { body: {} });
                      window.location.reload();
                    })
                  }
                >
                  Edit (new revision)
                </Button>
              )}
            </div>
            <Alert variant="error">{action.error}</Alert>
          </div>
        </Section>
      )}
      <EmailTrail emails={props.emails} />

      <DetailsCard report={report} canEdit={canEdit} onSaved={setReport} licences={props.licences} templates={props.templates} fillValues={fillValues} />

      <SectionsCard
        key={`sections-${report.id}`}
        reportId={report.id}
        initial={report.sections}
        suggestions={props.sectionTitles}
        canEdit={canEdit}
        fillValues={fillValues}
        onSaved={(sections) => setReport((current) => ({ ...current, sections }))}
      />

      {/* Standards only with a Standards Block installed (docs/reports-block.md "Standards"). */}
      {props.hasLibrary && (
        <Section title="Standards for the whole report" description="What the inspection was done against. Left off the PDF when empty.">
          <StandardsEditor
            key={`report-${report.updatedAt}`}
            value={report.standards}
            jobId={job.id}
            links={props.libraryLinks}
            canEdit={canEdit}
            path={`/reports/${report.id}/standards`}
            onSaved={(standards) => setReport((current) => ({ ...current, standards }))}
          />
        </Section>
      )}

      <Section
        title={`Items${report.items.length ? ` · ${report.items.length}` : ""}`}
        description="One issue each, with its photos."
        actions={canEdit && report.items.length > 0 ? <ActionButton icon={<Plus />} label="Add item" onClick={() => setItemSheet({ item: null })} /> : undefined}
        flush
      >
        {report.items.length === 0 ? (
          <div className="p-4 sm:p-5">
            <EmptyState title="No items yet" padded={false} action={canEdit ? <Button onClick={() => setItemSheet({ item: null })}>Add item</Button> : undefined}>
              Add an item for each issue: pick its photos, give it a title and say how bad it is.
            </EmptyState>
          </div>
        ) : (
          <ul className={rowLines}>
            {report.items.map((item, index) => (
              <li key={item.id} className="flex items-start gap-3 px-4 py-3 sm:px-5">
                <button type="button" className="flex min-w-0 flex-1 flex-col gap-1.5 text-left" onClick={() => setItemSheet({ item })}>
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold break-words">
                      <span className="text-muted-foreground">{index + 1}.</span> {fillReportText(item.title, valuesOf(item, index))}
                    </span>
                    {item.severity && <SeverityTag name={item.severity.name} colour={item.severity.colour} />}
                  </span>
                  {(areaName(item.buildingId, item.levelId) || item.room) && (
                    <span className="text-sm text-muted-foreground">{[areaName(item.buildingId, item.levelId), item.room].filter(Boolean).join(" · ")}</span>
                  )}
                  {item.notes && <span className="line-clamp-2 text-sm">{fillReportText(item.notes, valuesOf(item, index))}</span>}
                  {props.hasLibrary && item.standards.length > 0 && <span className="text-sm text-muted-foreground">{item.standards.map(referenceText).join("; ")}</span>}
                  {item.photos.length > 0 && (
                    <span className="flex gap-1.5 overflow-hidden">
                      {item.photos.slice(0, 6).map((photo) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={photo.id} src={`/api/files/${photo.fileId}?v=thumb`} alt={photo.caption ?? ""} className="size-14 shrink-0 rounded-md bg-muted object-cover" />
                      ))}
                      {item.photos.length > 6 && <span className="flex size-14 shrink-0 items-center justify-center rounded-md bg-muted text-sm font-semibold">+{item.photos.length - 6}</span>}
                    </span>
                  )}
                  {item.missingPhotos > 0 && <span className="text-sm text-muted-foreground">{item.missingPhotos === 1 ? "1 photo has been deleted from the job" : `${item.missingPhotos} photos have been deleted from the job`}</span>}
                </button>
                {canEdit && index > 0 && (
                  <Button variant="outline" size="icon" aria-label="Move up" title="Move up" disabled={action.busy} onClick={() => void moveUp(index)}>
                    <ArrowUp className="size-4" />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        <Alert variant="error">{action.error}</Alert>
      </Section>

      {props.canQuote && report.items.length > 0 && (
        <Section title="Quote the fixes" description="The items become lines on a quote, ready for you to put the costs in.">
          {quotes.length > 0 && (
            <ul className="mb-4 flex flex-col gap-2">
              {quotes.map((quote) => (
                <li key={`${quote.quoteId}-${quote.createdAt}`} className="text-sm">
                  <a href={`/quotes/${quote.quoteId}`} className="font-semibold text-primary hover:underline">
                    {quote.quoteNumber}
                  </a>{" "}
                  <span className="text-muted-foreground">
                    · {quote.itemCount} item{quote.itemCount === 1 ? "" : "s"} · {quote.how === "added" ? "added to the job's draft quote" : quote.how === "variation" ? "a Variation of the job's quote" : "new quote"} · {dayLabel(quote.createdAt.slice(0, 10))}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Button variant="outline" onClick={() => setQuoteOpen(true)}>
            Make a quote
          </Button>
        </Section>
      )}

      {report.sentVersions.length > 0 && (
        <Section flush title="Sent versions">
          <ul className={rowLines}>
            {report.sentVersions.map((version) => (
              <li key={version.revision} className="flex min-h-touch-lg items-center gap-3 px-4 py-3 sm:px-5">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">Rev {version.revision}</span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {dayLabel(version.sentAt.slice(0, 10))} · {version.sentTo ? `Emailed to ${version.sentTo}` : "Sent by you"} · {version.sentBy}
                  </span>
                </span>
                <Button variant="outline" size="sm" asChild>
                  <a href={`/reports/${report.id}/pdf/rev/${version.revision}`}>
                    <FileText /> PDF
                  </a>
                </Button>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {draft && props.canSend && (
        <div className="sticky bottom-24 z-10 flex flex-col gap-2 sm:static sm:flex-row sm:justify-end md:bottom-4">
          {/* The faded button floats over the page on phones: blur what's behind it so it still reads (as on quotes). */}
          <div className={cn("rounded-(--radius-button)", !canSendNow && "bg-background/40 backdrop-blur-md")}>
            <Button size="lg" className="w-full shadow-lg sm:shadow-sm" disabled={!canSendNow} onClick={() => setSending(true)}>
              <Send /> {report.revisionNumber ? `Send Rev ${nextLetter}` : "Send report"}
            </Button>
          </div>
        </div>
      )}

      {props.canDelete && <DeleteCard reportId={report.id} jobId={job.id} />}

      {itemSheet && (
        <ItemSheet
          key={itemSheet.item?.id ?? "new"}
          reportId={report.id}
          jobId={job.id}
          item={itemSheet.item}
          areas={areas}
          areaName={areaName}
          number={itemSheet.item ? report.items.findIndex((entry) => entry.id === itemSheet.item!.id) + 1 : report.items.length + 1}
          itemValues={itemValues}
          titles={titles}
          onTitleSaved={(title) => setTitles((list) => [...list, title])}
          severities={props.severities}
          books={props.standards}
          standardsOn={props.hasLibrary}
          libraryLinks={props.libraryLinks}
          rooms={props.rooms}
          photos={props.photos}
          canEdit={canEdit}
          canSaveTitles={props.canSaveTitles}
          canTakePhotos={props.canTakePhotos}
          onClose={() => setItemSheet(null)}
          onSaved={() => {
            setItemSheet(null);
            void reload();
          }}
        />
      )}

      {sending && <SendSheet report={report} nextLetter={nextLetter} clientEmail={props.clientEmail} emailReady={props.emailReady} onClose={() => setSending(false)} />}
      {emailing && <EmailSheet report={report} clientEmail={props.clientEmail} emailReady={props.emailReady} onClose={() => setEmailing(false)} />}

      {quoteOpen && (
        <QuoteSheet
          report={report}
          titleOf={(item) => fillReportText(item.title, valuesOf(item, report.items.indexOf(item)))}
          onClose={() => setQuoteOpen(false)}
          onMade={(quote) => {
            setQuotes((list) => [quote, ...list]);
            setQuoteOpen(false);
            window.location.href = `/quotes/${quote.quoteId}`;
          }}
        />
      )}
    </Stack>
    </>
  );
}

// ---------------------------------------------------------------- sending

/** Send: email it with the PDF attached, or mark it sent and send it yourself. Like a quote's Send. */
function SendSheet({ report, nextLetter, clientEmail, emailReady, onClose }: { report: ReportJson; nextLetter: string; clientEmail: string; emailReady: boolean; onClose: () => void }) {
  const [how, setHow] = useState<"email" | "manual">(emailReady ? "email" : "manual");
  const [to, setTo] = useState(clientEmail);
  const [message, setMessage] = useState("");
  const [signatureDesignId, setSignatureDesignId] = useState<string | null>(null);
  const action = useAction();
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent desktop="dialog" title={`Send ${report.number} Rev ${nextLetter}`} description="The PDF is kept as sent and won't change. Its items go on the job's Checklist.">
        <form
          className="flex flex-col gap-3 px-2"
          onSubmit={async (event) => {
            event.preventDefault();
            const result = await action.run(() => api(`/reports/${report.id}/send`, { body: how === "email" ? { how, to, message: message || undefined, signatureDesignId } : { how } }));
            if (result) window.location.reload();
          }}
        >
          <Segmented
            label="How"
            value={how}
            onChange={setHow}
            items={[
              { value: "email", label: "Email it" },
              { value: "manual", label: "I'll send it" },
            ]}
          />
          {how === "email" ? (
            emailReady ? (
              <>
                <Field label="To" type="email" inputMode="email" value={to} onChange={(event) => setTo(event.target.value)} required />
                <TextBox id="send-message" label="Message" hint="Optional. The PDF is attached, and replies come to you." value={message} onChange={setMessage} />
                <SignaturePicker emailType="reports.sentEmail" message={message} value={signatureDesignId} onChange={setSignatureDesignId} />
              </>
            ) : (
              <Alert>Email isn&apos;t set up yet (Settings › Domain &amp; mail server). Choose &quot;I&apos;ll send it&quot; and send the PDF yourself.</Alert>
            )
          ) : (
            <p className="text-sm text-muted-foreground">Marks the report as sent and keeps the PDF. Download it and send it however you like.</p>
          )}
          <Alert variant="error">{action.error}</Alert>
          <FormActions>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={action.busy || (how === "email" && !emailReady)}>
              {action.busy ? "Sending…" : how === "email" ? "Send" : "Mark as sent"}
            </Button>
          </FormActions>
        </form>
      </SheetContent>
    </Sheet>
  );
}

/** Email it: the last sent version again (it was sent by hand, or someone else wants a copy). */
function EmailSheet({ report, clientEmail, emailReady, onClose }: { report: ReportJson; clientEmail: string; emailReady: boolean; onClose: () => void }) {
  const [to, setTo] = useState(clientEmail);
  const [message, setMessage] = useState("");
  const [signatureDesignId, setSignatureDesignId] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const action = useAction();
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent desktop="dialog" title={`Email ${report.number} Rev ${report.revision}`} description="The PDF as it was sent, attached.">
        <form
          className="flex flex-col gap-3 px-2"
          onSubmit={async (event) => {
            event.preventDefault();
            const result = await action.run(() => api(`/reports/${report.id}/email`, { body: { to, message: message || undefined, signatureDesignId } }));
            if (result) setSent(true);
          }}
        >
          {!emailReady ? (
            <Alert>Email isn&apos;t set up yet (Settings › Domain &amp; mail server). Download the PDF and send it yourself.</Alert>
          ) : sent ? (
            <Alert variant="success">Sent to {to}.</Alert>
          ) : (
            <>
              <Field label="To" type="email" inputMode="email" value={to} onChange={(event) => setTo(event.target.value)} required />
              <TextBox id="email-message" label="Message" hint="Optional. Replies come to you." value={message} onChange={setMessage} />
              <SignaturePicker emailType="reports.sentEmail" message={message} value={signatureDesignId} onChange={setSignatureDesignId} />
            </>
          )}
          <Alert variant="error">{action.error}</Alert>
          <FormActions>
            <Button type="button" variant="outline" onClick={onClose}>
              {sent ? "Done" : "Cancel"}
            </Button>
            {emailReady && !sent && (
              <Button type="submit" disabled={action.busy || !to}>
                {action.busy ? "Sending…" : "Send"}
              </Button>
            )}
          </FormActions>
        </form>
      </SheetContent>
    </Sheet>
  );
}

// ---------------------------------------------------------------- details

function DetailsCard({
  report,
  canEdit,
  onSaved,
  licences,
  templates,
  fillValues,
}: {
  report: ReportJson;
  canEdit: boolean;
  onSaved: (report: ReportJson) => void;
  licences: { id: string; label: string }[] | null;
  templates: { id: string; name: string; isDefault: boolean }[];
  fillValues: PlaceholderValues;
}) {
  const choose = useAction();
  const [title, setTitle] = useState(report.title);
  const [reportDate, setReportDate] = useState(report.reportDate);
  const action = useAction();
  const changed = title !== report.title || reportDate !== report.reportDate;

  if (!canEdit)
    return (
      <Section title="Details">
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-muted-foreground">Date</dt>
            <dd className="font-medium">{dayLabel(report.reportDate)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Prepared by</dt>
            <dd className="font-medium">{report.preparedByName}</dd>
          </div>
          {report.licenceLabel && (
            <div>
              <dt className="text-muted-foreground">Licence</dt>
              <dd className="font-medium">{report.licenceLabel}</dd>
            </div>
          )}
        </dl>
      </Section>
    );

  return (
    <Section title="Details" description={`Prepared by ${report.preparedByName}`}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void action.run(async () => onSaved(await api<ReportJson>(`/reports/${report.id}`, { method: "PUT", body: { title, reportDate } })));
        }}
      >
        <div className="flex flex-col gap-2">
          <Field label="Title" value={title} onChange={(event) => setTitle(event.target.value)} />
          <PlaceholderPreview text={title} values={fillValues} inItem={false} />
        </div>
        <Field label="Date" type="date" value={reportDate} onChange={(event) => setReportDate(event.target.value)} hint="The day of the inspection." />
        {licences && (
          <SelectField
            label="Licence on the report"
            hint={licences.length ? "Prints under Prepared by. From your Wallet." : "Add your licence to your Wallet to print its number on reports."}
            value={report.licenceId ?? ""}
            disabled={choose.busy}
            onChange={(event) => void choose.run(async () => onSaved(await api<ReportJson>(`/reports/${report.id}/licence`, { method: "PUT", body: { licenceId: event.target.value || null } })))}
            options={[{ value: "", label: "None" }, ...licences.map((licence) => ({ value: licence.id, label: licence.label }))]}
          />
        )}
        {templates.length > 1 && (
          <SelectField
            label="Template"
            hint="How the PDF looks (Settings › Document templates)."
            value={report.templateId ?? ""}
            disabled={choose.busy}
            onChange={(event) => void choose.run(async () => onSaved(await api<ReportJson>(`/reports/${report.id}/template`, { method: "PUT", body: { templateId: event.target.value || null } })))}
            options={[
              { value: "", label: `The default (${templates.find((template) => template.isDefault)?.name ?? "first"})` },
              ...templates.map((template) => ({ value: template.id, label: template.name })),
            ]}
          />
        )}
        <Alert variant="error">{choose.error}</Alert>
        <Alert variant="error">{action.error}</Alert>
        {changed && (
          <FormActions>
            <Button type="submit" disabled={!title.trim() || action.busy}>
              Save details
            </Button>
          </FormActions>
        )}
      </form>
    </Section>
  );
}

// ---------------------------------------------------------------- Sections

/**
 * Titled writing at the start of the report, as many as wanted, in order:
 * "Attendance: I attended the site on behalf of…", "Recommendations: …".
 * Left off the PDF when there are none.
 */
function SectionsCard({
  reportId,
  initial,
  suggestions,
  canEdit,
  fillValues,
  onSaved,
}: {
  reportId: string;
  initial: ReportSectionJson[];
  suggestions: string[];
  canEdit: boolean;
  fillValues: PlaceholderValues;
  onSaved: (sections: ReportSectionJson[]) => void;
}) {
  const [sections, setSections] = useState(initial.map(({ title, body }) => ({ title, body })));
  const [dirty, setDirty] = useState(false);
  const action = useAction();
  const update = (next: { title: string; body: string }[]) => {
    setSections(next);
    setDirty(true);
  };
  const used = new Set(sections.map((section) => section.title.trim().toLowerCase()));
  const offered = suggestions.filter((title) => !used.has(title.toLowerCase())).slice(0, 8);

  if (!canEdit)
    return initial.length ? (
      <Section title="Sections">
        <div className="flex flex-col gap-5">
          {initial.map((section) => (
            <div key={section.id}>
              {section.title && <h3 className="font-semibold">{fillReportText(section.title, fillValues)}</h3>}
              <p className="whitespace-pre-wrap">{fillReportText(section.body, fillValues)}</p>
            </div>
          ))}
        </div>
      </Section>
    ) : null;

  return (
    <Section title="Sections" description="Writing at the start of the report, e.g. Attendance or Recommendations. Add as many as you like.">
      <div className="flex flex-col gap-4">
        {sections.map((section, index) => (
          <div key={index} className="flex flex-col gap-3 rounded-lg bg-muted/50 p-3">
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <Field label="Title" placeholder="e.g. Attendance" value={section.title} onChange={(event) => update(sections.map((entry, position) => (position === index ? { ...entry, title: event.target.value } : entry)))} />
              </div>
              {index > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Move up"
                  title="Move up"
                  onClick={() => {
                    const next = [...sections];
                    [next[index - 1], next[index]] = [next[index]!, next[index - 1]!];
                    update(next);
                  }}
                >
                  <ArrowUp className="size-4" />
                </Button>
              )}
              <Button type="button" variant="outline" size="icon" aria-label="Remove this section" title="Remove" onClick={() => update(sections.filter((_, position) => position !== index))}>
                <X className="size-4" />
              </Button>
            </div>
            <PlaceholderPreview text={section.title} values={fillValues} inItem={false} />
            <PlaceholderTextBox
              id={`section-${index}`}
              label="Message"
              rows={5}
              values={fillValues}
              value={section.body}
              placeholder="e.g. I attended {site} on {date} to inspect…"
              onChange={(body) => update(sections.map((entry, position) => (position === index ? { ...entry, body } : entry)))}
            />
          </div>
        ))}
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">Add a section</span>
          <div className="flex flex-wrap gap-2">
            {offered.map((title) => (
              <button key={title} type="button" className="inline-flex h-touch items-center gap-1.5 rounded-full border border-input px-3 text-sm font-medium hover:bg-hover" onClick={() => update([...sections, { title, body: "" }])}>
                <Plus className="size-4" /> {title}
              </button>
            ))}
            <button type="button" className="inline-flex h-touch items-center gap-1.5 rounded-full border border-dashed border-input px-3 text-sm font-medium hover:bg-hover" onClick={() => update([...sections, { title: "", body: "" }])}>
              <Plus className="size-4" /> Blank section
            </button>
          </div>
        </div>
        <Alert variant="error">{action.error}</Alert>
        {dirty && (
          <div>
            <Button
              type="button"
              disabled={action.busy}
              onClick={() =>
                void action.run(async () => {
                  const saved = await api<ReportSectionJson[]>(`/reports/${reportId}/sections`, { method: "PUT", body: { sections: sections.map((section) => ({ title: section.title.trim(), body: section.body.trim() })) } });
                  setSections(saved.map(({ title, body }) => ({ title, body })));
                  setDirty(false);
                  onSaved(saved);
                })
              }
            >
              Save sections
            </Button>
          </div>
        )}
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------- Standards

interface RefDraft {
  standardId: string | null;
  code: string;
  version: string;
  bookTitle: string;
  name: string;
  clause: string;
  clauseHeading: string;
  note: string;
  /** Picked from the Standards Block: its details are copied and shown as they were picked. */
  sourceBlockId: string | null;
  sourceReference: string | null;
  /** Typed in by hand: the Standard box shows. */
  typed: boolean;
}

/** A clause found in the Standards Block (GET /api/reports/standards/search). */
interface FoundClause {
  reference: string;
  bookTitle: string;
  code: string;
  version: string;
  clause: string;
  clauseHeading: string | null;
  sourceBlockId: string;
  openUrl: string;
  jobEdition?: boolean;
  superseded?: boolean;
}

const draftOf = (reference: StandardRefJson): RefDraft => ({
  standardId: reference.standardId,
  code: reference.code,
  version: reference.version ?? "",
  bookTitle: reference.bookTitle ?? "",
  name: reference.name,
  clause: reference.clause ?? "",
  clauseHeading: reference.clauseHeading ?? "",
  note: reference.note ?? "",
  sourceBlockId: reference.sourceBlockId,
  sourceReference: reference.sourceReference,
  typed: false,
});

const bodyOf = (draft: RefDraft) => {
  const shared = { clause: draft.clause || null, clauseHeading: draft.clauseHeading || null, note: draft.note || null };
  if (draft.sourceBlockId && draft.sourceReference) {
    return { ...shared, standardId: null, code: draft.code, version: draft.version || null, bookTitle: draft.bookTitle || null, sourceBlockId: draft.sourceBlockId, sourceReference: draft.sourceReference };
  }
  if (draft.standardId) return { ...shared, standardId: draft.standardId };
  return { ...shared, standardId: null, code: draft.code, version: draft.version || null };
};

/** "Cl 3.7.2" for a bare number; tables and figures keep their word. */
const clauseText = (clause: string) => (/^\d/.test(clause) ? `Cl ${clause}` : clause);

/**
 * The Standards on a report or an item (docs/reports-block.md "Standards"):
 * search the Standards Block's clauses (the job's editions first) and tap one
 * to add it, with its details copied in; or type one in by hand. With `path`
 * it saves itself; without, the parent saves (an item's sheet) through `onChange`.
 */
function StandardsEditor({
  value,
  jobId,
  links,
  canEdit,
  path,
  onSaved,
  onChange,
}: {
  value: StandardRefJson[];
  jobId: string;
  /** Where each library reference opens, by its reference. */
  links: Record<string, string>;
  canEdit: boolean;
  path?: string;
  onSaved?: (standards: StandardRefJson[]) => void;
  onChange?: (drafts: RefDraft[]) => void;
}) {
  const [drafts, setDrafts] = useState<RefDraft[]>(value.map(draftOf));
  const [dirty, setDirty] = useState(false);
  const [search, setSearch] = useState("");
  const [found, setFound] = useState<FoundClause[] | null>(null);
  const [opened, setOpened] = useState<Record<string, string>>({});
  const action = useAction();
  const update = (next: RefDraft[]) => {
    setDrafts(next);
    setDirty(true);
    onChange?.(next);
  };
  const openUrl = (draft: RefDraft) => (draft.sourceReference ? (opened[draft.sourceReference] ?? links[draft.sourceReference]) : undefined);

  const runSearch = (text: string) => {
    setSearch(text);
    if (!text.trim()) return setFound(null);
    const query = new URLSearchParams({ text: text.trim(), job: jobId });
    void api<FoundClause[]>(`/reports/standards/search?${query}`)
      .then(setFound)
      .catch(() => setFound([]));
  };
  const pick = (clause: FoundClause) => {
    setOpened((current) => ({ ...current, [clause.reference]: clause.openUrl }));
    update([
      ...drafts,
      {
        standardId: null,
        code: clause.code,
        version: clause.version,
        bookTitle: clause.bookTitle,
        name: clause.version ? `${clause.code}:${clause.version}` : clause.code,
        clause: clause.clause,
        clauseHeading: clause.clauseHeading ?? "",
        note: "",
        sourceBlockId: clause.sourceBlockId,
        sourceReference: clause.reference,
        typed: false,
      },
    ]);
    setSearch("");
    setFound(null);
  };
  const taken = new Set(drafts.map((draft) => draft.sourceReference).filter(Boolean));

  if (!canEdit) {
    return value.length ? (
      <ul className="flex flex-col gap-1">
        {value.map((reference) => {
          const href = reference.sourceReference ? links[reference.sourceReference] : undefined;
          return (
            <li key={reference.id}>
              {href ? (
                <a href={href} className="font-medium hover:underline">
                  {referenceText(reference)}
                </a>
              ) : (
                <span className="font-medium">{referenceText(reference)}</span>
              )}
              {reference.note && <span className="block text-sm text-muted-foreground">{reference.note}</span>}
            </li>
          );
        })}
      </ul>
    ) : (
      <p className="text-sm text-muted-foreground">None.</p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {drafts.map((draft, index) => {
        const fromLibrary = !!(draft.sourceBlockId && draft.sourceReference);
        const href = openUrl(draft);
        const set = (change: Partial<RefDraft>) => update(drafts.map((entry, position) => (position === index ? { ...entry, ...change } : entry)));
        return (
          <div key={index} className="flex flex-col gap-3 rounded-lg bg-muted/50 p-3">
            <div className="flex items-start gap-2">
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="font-semibold break-words">
                  {draft.typed ? "Typed in" : draft.name}
                  {fromLibrary && draft.clause && ` ${clauseText(draft.clause)}`}
                </span>
                {fromLibrary && (draft.clauseHeading || draft.bookTitle) && <span className="text-sm text-muted-foreground">{draft.clauseHeading || draft.bookTitle}</span>}
                {href && (
                  <a href={href} className="text-sm font-medium text-primary hover:underline">
                    Open in Standards
                  </a>
                )}
              </span>
              <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${draft.name || "this Standard"}`} onClick={() => update(drafts.filter((_, position) => position !== index))}>
                <X className="size-4" />
              </Button>
            </div>
            {draft.typed && <Field label="Standard" placeholder="e.g. AS/NZS 3017:2022" value={draft.code} onChange={(event) => set({ code: event.target.value })} />}
            {!fromLibrary && (
              <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
                <Field label="Clause" placeholder="e.g. 3.7.2" value={draft.clause} onChange={(event) => set({ clause: event.target.value })} />
                <Field label="Clause heading" placeholder="Optional" value={draft.clauseHeading} onChange={(event) => set({ clauseHeading: event.target.value })} />
              </div>
            )}
            <Field label="Note" placeholder="Optional" value={draft.note} onChange={(event) => set({ note: event.target.value })} />
          </div>
        );
      })}
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">Add a Standard</span>
        <SearchInput label="Search Standards" placeholder="Search clauses, e.g. 3.7.2 or RCD" value={search} onChange={(event) => runSearch(event.target.value)} />
        {found && (
          <div className="overflow-hidden rounded-lg bg-muted/40">
            {found.length === 0 ? (
              <p className="px-3 py-3 text-sm text-muted-foreground">
                Nothing matches. Add clauses to your books in{" "}
                <a href="/standards" className="font-medium text-primary hover:underline">
                  Standards
                </a>
                , or type one in below.
              </p>
            ) : (
              <ul className={rowLines}>
                {found.map((clause) => (
                  <li key={`${clause.sourceBlockId}:${clause.reference}`}>
                    <button
                      type="button"
                      disabled={taken.has(clause.reference)}
                      className={cn("flex min-h-touch w-full items-center gap-3 px-3 py-2 text-left hover:bg-hover", taken.has(clause.reference) && "opacity-50")}
                      onClick={() => pick(clause)}
                    >
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="break-words">
                          <span className="font-semibold">{clauseText(clause.clause)}</span> {clause.clauseHeading}
                        </span>
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                          {clause.version ? `${clause.code}:${clause.version}` : clause.code}
                          {clause.bookTitle ? ` ${clause.bookTitle}` : ""}
                          {clause.jobEdition && <Badge variant="outline">This job</Badge>}
                          {clause.superseded && <Badge variant="outline">Superseded</Badge>}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => update([...drafts, { standardId: null, code: "", version: "", bookTitle: "", name: "", clause: "", clauseHeading: "", note: "", sourceBlockId: null, sourceReference: null, typed: true }])}
          >
            <Plus className="size-4" /> Type one in
          </Button>
        </div>
      </div>
      {path && dirty && (
        <div>
          <Button
            type="button"
            disabled={action.busy}
            onClick={() =>
              void action.run(async () => {
                const saved = await api<StandardRefJson[]>(path, { method: "PUT", body: { standards: drafts.map(bodyOf) } });
                setDrafts(saved.map(draftOf));
                setDirty(false);
                onSaved?.(saved);
              })
            }
          >
            Save Standards
          </Button>
        </div>
      )}
      <Alert variant="error">{action.error}</Alert>
    </div>
  );
}

// ---------------------------------------------------------------- an item

function ItemSheet(props: {
  reportId: string;
  jobId: string;
  item: ReportItemJson | null;
  areas: Area[];
  areaName: (buildingId: string | null, levelId: string | null) => string | null;
  number: number;
  itemValues: ItemValuesFor;
  titles: TitleJson[];
  onTitleSaved: (title: TitleJson) => void;
  severities: SeverityJson[];
  books: StandardJson[];
  standardsOn: boolean;
  libraryLinks: Record<string, string>;
  rooms: string[];
  photos: JobPhotoJson[];
  canEdit: boolean;
  canSaveTitles: boolean;
  canTakePhotos: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { item, canEdit } = props;
  const [title, setTitle] = useState(item?.title ?? "");
  const [titleId, setTitleId] = useState<string | null>(item?.titleId ?? null);
  const [severityId, setSeverityId] = useState<string | null>(item?.severity?.id ?? null);
  const [area, setArea] = useState(areaKey(item?.buildingId ?? null, item?.levelId ?? null));
  const [areaTouched, setAreaTouched] = useState(!!item);
  const [room, setRoom] = useState(item?.room ?? "");
  const [notes, setNotes] = useState(item?.notes ?? "");
  const [photoIds, setPhotoIds] = useState<string[]>(item?.photos.map((photo) => photo.id) ?? []);
  const [standards, setStandards] = useState<RefDraft[] | null>(null);
  const [picking, setPicking] = useState(false);
  const action = useAction();

  const photoById = useMemo(() => {
    const known = new Map(props.photos.map((photo) => [photo.id, photo]));
    for (const photo of item?.photos ?? []) if (!known.has(photo.id)) known.set(photo.id, { ...photo });
    return known;
  }, [props.photos, item]);
  const shownTitles = props.titles.filter((entry) => !entry.hidden);
  // Picked from the list, or typed the same as one on it.
  const titleChosen = (entry: TitleJson) => titleId === entry.id || (!titleId && entry.name.toLowerCase() === title.trim().toLowerCase());
  const typedIsNew = !!title.trim() && !props.titles.some((entry) => entry.name.toLowerCase() === title.trim().toLowerCase());
  // A hidden tag already on the item stays offered.
  const severityChoices = props.severities.filter((severity) => !severity.hidden || severity.id === severityId);
  const [chosenBuilding, chosenLevel] = area ? area.split(":") : [null, null];
  const values = props.itemValues({
    number: props.number,
    title: title.trim(),
    severity: props.severities.find((severity) => severity.id === severityId)?.name ?? null,
    buildingId: chosenBuilding || null,
    levelId: chosenLevel || null,
    room: room.trim() || null,
    photoCount: photoIds.length,
  });

  const pickPhotos = (ids: string[]) => {
    setPhotoIds(ids);
    // Location: the first photo's area, until it's picked by hand.
    if (!areaTouched) {
      const first = ids.map((id) => photoById.get(id)).find((photo) => photo?.buildingId);
      if (first) setArea(areaKey(first.buildingId, first.levelId));
    }
  };

  const save = () =>
    action.run(async () => {
      const [buildingId, levelId] = area ? area.split(":") : [null, null];
      const body = {
        title: title.trim(),
        titleId,
        severityId,
        buildingId: buildingId || null,
        levelId: levelId || null,
        room: room.trim() || null,
        notes: notes.trim() || null,
        photoIds,
      };
      const saved = item
        ? await api<ReportItemJson>(`/reports/items/${item.id}`, { method: "PUT", body })
        : await api<ReportItemJson>(`/reports/${props.reportId}/items`, { body });
      if (standards) await api(`/reports/${props.reportId}/items/${saved.id}/standards`, { method: "PUT", body: { standards: standards.map(bodyOf) } });
      props.onSaved();
    });

  const remove = () =>
    action.run(async () => {
      if (!item) return;
      await api(`/reports/items/${item.id}`, { method: "DELETE" });
      props.onSaved();
    });

  const saveTitleToList = () =>
    action.run(async () => {
      const saved = await api<TitleJson>("/reports/titles/quick", { body: { name: title.trim() } });
      props.onTitleSaved(saved);
      setTitleId(saved.id);
    });

  return (
    <Sheet open onOpenChange={(open) => !open && props.onClose()}>
      <SheetContent
        side="right"
        title={item ? (canEdit ? "Change item" : fillReportText(item.title, values)) : "Add item"}
        footer={
          canEdit ? (
            <Button size="lg" className="w-full" disabled={!title.trim() || action.busy} onClick={() => void save()}>
              {item ? "Save item" : "Add item"}
            </Button>
          ) : undefined
        }
      >
        <div className="flex flex-col gap-5 px-2">
          {/* Title */}
          <div className="flex flex-col gap-2">
            <Field label="Title" placeholder="e.g. Loose wiring" value={title} disabled={!canEdit} onChange={(event) => (setTitle(event.target.value), setTitleId(null))} />
            {canEdit && <PlaceholderPreview text={title} values={values} inItem />}
            {canEdit && (
              <div className="flex flex-wrap gap-2">
                {shownTitles.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    aria-pressed={titleChosen(entry)}
                    onClick={() => (setTitle(entry.name), setTitleId(entry.id))}
                    className={cn("inline-flex min-h-10 items-center rounded-full border px-3 text-sm font-medium", titleChosen(entry) ? "border-primary bg-primary text-primary-foreground" : "border-input hover:bg-hover")}
                  >
                    {entry.name}
                  </button>
                ))}
              </div>
            )}
            {canEdit && props.canSaveTitles && typedIsNew && (
              <div>
                <Button type="button" variant="ghost" size="sm" disabled={action.busy} onClick={() => void saveTitleToList()}>
                  <Plus className="size-4 shrink-0" /> <span className="whitespace-normal text-left">Save "{title.trim()}" to the Titles list</span>
                </Button>
              </div>
            )}
          </div>

          {/* Severity */}
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">Severity</legend>
            <div className="flex flex-wrap gap-2">
              {[{ id: null as string | null, name: "None", colour: "" }, ...severityChoices].map((severity) => (
                <button
                  key={severity.id ?? "none"}
                  type="button"
                  disabled={!canEdit}
                  aria-pressed={severityId === severity.id}
                  onClick={() => setSeverityId(severity.id)}
                  className={cn("rounded-full border-2", severityId === severity.id ? "border-primary" : "border-transparent")}
                >
                  {severity.id ? <SeverityTag name={severity.name} colour={severity.colour} className="min-h-10" /> : <span className="inline-flex min-h-10 items-center rounded-full bg-muted px-3 text-sm font-semibold text-muted-foreground">None</span>}
                </button>
              ))}
            </div>
          </fieldset>

          {/* Location */}
          <div className="flex flex-col gap-3">
            {props.areas.length > 1 && (
              <SelectField
                label="Building and level"
                value={area}
                disabled={!canEdit}
                onChange={(event) => (setArea(event.target.value), setAreaTouched(true))}
                options={[{ value: "", label: "Not set" }, ...props.areas.map((entry) => ({ value: areaKey(entry.buildingId, entry.levelId), label: props.areaName(entry.buildingId, entry.levelId) ?? entry.buildingName }))]}
              />
            )}
            <Field label="Room" placeholder="e.g. Kitchen, Switchboard" list="report-rooms" value={room} disabled={!canEdit} onChange={(event) => setRoom(event.target.value)} />
            <datalist id="report-rooms">
              {props.rooms.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </div>

          {/* Notes */}
          {canEdit ? (
            <PlaceholderTextBox id="item-notes" label="Notes" rows={4} inItem values={values} value={notes} onChange={setNotes} placeholder="What's wrong and what's needed, e.g. Found in the {room}." />
          ) : (
            item?.notes && <p className="whitespace-pre-wrap">{fillReportText(item.notes, values)}</p>
          )}

          {/* Photos */}
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Photos{photoIds.length ? ` · ${photoIds.length}` : ""}</span>
            {photoIds.length > 0 && (
              <div className="grid grid-cols-3 gap-2">
                {photoIds.map((id) => {
                  const photo = photoById.get(id);
                  return (
                    <div key={id} className="relative">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {photo && <img src={`/api/files/${photo.fileId}?v=thumb`} alt={photo.caption ?? ""} className="aspect-square w-full rounded-md bg-muted object-cover" />}
                      {canEdit && (
                        <button type="button" aria-label="Take this photo off the item" onClick={() => setPhotoIds(photoIds.filter((entry) => entry !== id))} className="absolute top-1 right-1 flex size-8 items-center justify-center rounded-full bg-black/60 text-white">
                          <X className="size-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            {canEdit && (
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={() => setPicking(true)} disabled={props.photos.length === 0}>
                  <ImagePlus className="size-4" /> Pick photos
                </Button>
                {props.canTakePhotos && (
                  <a href={`/photos/capture/${props.jobId}`} className={buttonVariants({ variant: "outline" })}>
                    <Camera className="size-4" /> Take a photo
                  </a>
                )}
              </div>
            )}
            {canEdit && props.photos.length === 0 && <p className="text-sm text-muted-foreground">No photos on this job yet. Take some, then pick them here.</p>}
          </div>

          {/* Standards: only with a Standards Block installed. */}
          {props.standardsOn && (
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">Standards</span>
              <StandardsEditor value={item?.standards ?? []} jobId={props.jobId} links={props.libraryLinks} canEdit={canEdit} onChange={setStandards} />
            </div>
          )}

          <Alert variant="error">{action.error}</Alert>

          {canEdit && item && (
            <div className="border-t pt-4">
              <Button type="button" variant="ghost" className="text-destructive" disabled={action.busy} onClick={() => void remove()}>
                <Trash2 className="size-4" /> Take this item off the report
              </Button>
            </div>
          )}
        </div>
      </SheetContent>
      {picking && <PhotoPicker photos={props.photos} picked={photoIds} areaName={props.areaName} onClose={() => setPicking(false)} onDone={(ids) => (pickPhotos(ids), setPicking(false))} />}
    </Sheet>
  );
}

/** The job's photos, newest first, to tick for an item. */
function PhotoPicker({
  photos,
  picked,
  areaName,
  onClose,
  onDone,
}: {
  photos: JobPhotoJson[];
  picked: string[];
  areaName: (buildingId: string | null, levelId: string | null) => string | null;
  onClose: () => void;
  onDone: (ids: string[]) => void;
}) {
  const [ticked, setTicked] = useState<string[]>(picked);
  const toggle = (id: string) => setTicked((list) => (list.includes(id) ? list.filter((entry) => entry !== id) : [...list, id]));
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        title="Pick photos"
        description="Tap photos to put them on the item, in the order you tap them."
        footer={
          <Button size="lg" className="w-full" onClick={() => onDone(ticked)}>
            Use {ticked.length} photo{ticked.length === 1 ? "" : "s"}
          </Button>
        }
      >
        <div className="grid grid-cols-3 gap-2 px-2 sm:grid-cols-4">
          {photos.map((photo) => {
            const position = ticked.indexOf(photo.id);
            return (
              <button key={photo.id} type="button" aria-pressed={position >= 0} onClick={() => toggle(photo.id)} className="relative text-left">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/files/${photo.fileId}?v=thumb`} alt={photo.caption ?? ""} className={cn("aspect-square w-full rounded-md bg-muted object-cover", position >= 0 && "ring-4 ring-primary")} />
                {position >= 0 && <span className="absolute top-1 left-1 flex size-7 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">{position + 1}</span>}
                <span className="mt-1 block truncate text-xs text-muted-foreground">{[photo.tag === "BEFORE" ? "Before" : photo.tag === "AFTER" ? "After" : null, areaName(photo.buildingId, photo.levelId), dayLabel(photo.at.slice(0, 10))].filter(Boolean).join(" · ")}</span>
              </button>
            );
          })}
        </div>
      </SheetContent>
    </Sheet>
  );
}

// ---------------------------------------------------------------- Make a quote

/**
 * Pick the items for the quote (all to start with), tick any that are
 * optional extras (none to start with: every line is fixed), and choose
 * whether each line carries its Severity tag.
 */
function QuoteSheet({ report, titleOf, onClose, onMade }: { report: ReportJson; titleOf: (item: ReportItemJson) => string; onClose: () => void; onMade: (quote: ReportQuoteJson) => void }) {
  const [itemIds, setItemIds] = useState(report.items.map((item) => item.id));
  const [optionalIds, setOptionalIds] = useState<string[]>([]);
  const [withSeverity, setWithSeverity] = useState(report.items.some((item) => item.severity));
  const action = useAction();
  const lineText = (item: ReportItemJson) => (withSeverity && item.severity ? `${titleOf(item)} (${item.severity.name})` : titleOf(item));
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((entry) => entry !== id) : [...list, id]);

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="right"
        title="Make a quote"
        description="Each item becomes a line at $0 for you to price. No quote on the job yet: a new one. The job's quote still a draft: the lines are added to it. Already sent or accepted: a Variation of it, on this job."
        footer={
          <Button
            size="lg"
            className="w-full"
            disabled={!itemIds.length || action.busy}
            onClick={() => void action.run(async () => onMade(await api<ReportQuoteJson>(`/reports/${report.id}/quotes`, { body: { itemIds, optionalIds: optionalIds.filter((id) => itemIds.includes(id)), withSeverity } })))}
          >
            Make quote with {itemIds.length} line{itemIds.length === 1 ? "" : "s"}
          </Button>
        }
      >
        <div className="flex flex-col gap-4 px-2">
          <label className="flex items-center justify-between gap-4">
            <SwitchText title="Put the severity in each line" description='e.g. "Loose wiring (Dangerous)"' />
            <Switch checked={withSeverity} onCheckedChange={setWithSeverity} />
          </label>
          <ul className={cn(rowLines, "rounded-lg bg-card")}>
            {report.items.map((item) => {
              const picked = itemIds.includes(item.id);
              const optional = optionalIds.includes(item.id);
              return (
                <li key={item.id} className="flex flex-col gap-2 px-3 py-3">
                  <button type="button" aria-pressed={picked} onClick={() => setItemIds(toggle(itemIds, item.id))} className="flex items-start gap-3 text-left">
                    <span className={cn("mt-0.5 flex size-6 shrink-0 items-center justify-center rounded border-2", picked ? "border-primary bg-primary text-primary-foreground" : "border-input")}>{picked && <Check className="size-4" />}</span>
                    <span className={cn("min-w-0 flex-1 font-medium break-words", !picked && "text-muted-foreground line-through")}>{lineText(item)}</span>
                  </button>
                  {picked && (
                    <label className="ml-9 flex items-center justify-between gap-3">
                      <SwitchText title="Optional extra" description={optional ? "The client can choose it" : "Off: a fixed line on the quote"} />
                      <Switch checked={optional} onCheckedChange={() => setOptionalIds(toggle(optionalIds, item.id))} />
                    </label>
                  )}
                </li>
              );
            })}
          </ul>
          <Alert variant="error">{action.error}</Alert>
        </div>
      </SheetContent>
    </Sheet>
  );
}

// ---------------------------------------------------------------- delete

function DeleteCard({ reportId, jobId }: { reportId: string; jobId: string }) {
  const [sure, setSure] = useState(false);
  const action = useAction();
  return (
    <Section title="Delete report" description="It waits in Settings › Recently deleted first, where an Admin can put it back.">
      {sure ? (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setSure(false)}>
            Keep it
          </Button>
          <Button
            variant="destructive"
            disabled={action.busy}
            onClick={() =>
              void action.run(async () => {
                await api(`/reports/${reportId}`, { method: "DELETE" });
                window.location.href = `/reports/job/${jobId}`;
              })
            }
          >
            Yes, delete it
          </Button>
        </div>
      ) : (
        <Button variant="outline" className="text-destructive" onClick={() => setSure(true)}>
          <Trash2 className="size-4" /> Delete report
        </Button>
      )}
      <Alert variant="error">{action.error}</Alert>
    </Section>
  );
}

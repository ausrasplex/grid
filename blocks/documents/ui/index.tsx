// Documents pages and the panels it puts on other pages.
//   /documents                         every library, search, upload
//   /documents/library/<id>            one library
//   /documents/doc/<id>[/<versionId>]  one document in the viewer
//   /documents/job/<projectId>         a job's documents and folders
//   /documents/settings                Settings › Document libraries
//   /documents/icon/<icon key>         manuals linked to an icon type (phase 4c part 3)
//   panel "job.area"                   "Documents · 12" on a job page
//   panel "storage.deleted"            Recently deleted documents
//   slot "documents.sheet"             other Blocks add to the spreadsheet viewer (row sign-offs)

import { AddMoreChip, CardLink, rowLines } from "@grid/ui";
import { ExternalLink, FolderOpen } from "lucide-react";
import { can, forbidden, notFound } from "@grid/core";
import { getStorageSettings } from "@grid/db";
import type { BlockPages, BlockPanels, SheetViewerPanelProps } from "@grid/ui";
import { getProject, type JobAddMorePanelProps, type JobAreaPanelProps } from "@grid/block-projects";
import { documentsForJobPanel, iconDocuments, getDocument, getSettings, jobDocuments, listDeleted, listLibraries, listLibraryDocuments } from "../service";
import { DeletedDocuments, type DeletedDocumentJson } from "./DeletedDocuments";
import { DocumentPage, type DocumentJson } from "./DocumentPage";
import { DocumentsHome } from "./DocumentsHome";
import { IconDocuments } from "./IconDocuments";
import { JobDocuments, type JobDocumentsJson } from "./JobDocuments";
import { LibrarySettings } from "./LibrarySettings";
import type { DocumentRowJson } from "./shared";

/** Dates → strings, the way they reach a client component anyway. */
const json = <T,>(value: unknown): T => JSON.parse(JSON.stringify(value)) as T;

async function home(ctx: Parameters<BlockPages[string]>[0]["ctx"], libraryId: string | null) {
  const [libraries, documents] = await Promise.all([listLibraries(ctx), listLibraryDocuments(ctx, null)]);
  if (libraryId && !libraries.some((library) => library.id === libraryId)) throw notFound();
  return (
    <DocumentsHome
      libraries={libraries}
      documents={json<DocumentRowJson[]>(documents)}
      libraryId={libraryId}
      permissions={{ upload: can(ctx, "documents.upload"), manageLibraries: can(ctx, "documents.libraries.manage") }}
    />
  );
}

export const pages: BlockPages = {
  "": async ({ ctx }) => home(ctx, null),
  library: async ({ ctx, params: [libraryId] }) => home(ctx, libraryId ?? null),

  doc: async ({ ctx, params: [documentId, versionId], panels }) => {
    const document = await getDocument(ctx, documentId ?? "", versionId ?? null);
    // A spreadsheet on screen: other Blocks' bits for the viewer (row sign-offs).
    const shownId = versionId && document.versions.some((version) => version.id === versionId) ? versionId : document.currentVersionId;
    const shown = document.versions.find((version) => version.id === shownId);
    const sheetPanel: SheetViewerPanelProps | undefined =
      shown?.kind === "spreadsheet"
        ? { document: { id: document.id, title: document.title, projectId: document.job?.id ?? null }, version: { id: shown.id, isCurrent: shown.id === document.currentVersionId } }
        : undefined;
    const sheetPanels = sheetPanel ? await panels("documents.sheet", { ...sheetPanel }) : undefined;
    const [libraries, job, settings] = await Promise.all([
      document.library ? listLibraries(ctx) : Promise.resolve([]),
      document.job ? jobDocuments(ctx, document.job.id) : Promise.resolve(null),
      getStorageSettings(),
    ]);
    return (
      <DocumentPage
        initial={json<DocumentJson>(document)}
        versionId={versionId && document.versions.some((version) => version.id === versionId) ? versionId : null}
        libraries={libraries.map((library) => ({ id: library.id, name: library.name }))}
        folders={job?.folders ?? []}
        permissions={{ upload: can(ctx, "documents.upload"), edit: can(ctx, "documents.edit"), delete: can(ctx, "documents.delete") }}
        deletedDays={settings.deletedDays}
        sheetPanel={sheetPanel}
        sheetPanels={sheetPanels}
      />
    );
  },

  job: async ({ ctx, params: [projectId] }) => {
    const job = await getProject(ctx, projectId ?? "");
    const data = await jobDocuments(ctx, job.id);
    return <JobDocuments job={{ id: job.id, name: job.name }} initial={json<JobDocumentsJson>(data)} permissions={{ upload: can(ctx, "documents.upload"), edit: can(ctx, "documents.edit") }} />;
  },

  icon: async ({ ctx, params: [iconKey] }) => {
    const key = decodeURIComponent(iconKey ?? "");
    const rows = await iconDocuments(ctx, key);
    return <IconDocuments iconKey={key} initial={json<DocumentRowJson[]>(rows)} canEdit={can(ctx, "documents.edit")} />;
  },

  settings: async ({ ctx }) => {
    if (!can(ctx, "documents.libraries.manage")) throw forbidden("Only people who set up document libraries can change these");
    const [libraries, settings] = await Promise.all([listLibraries(ctx), getSettings(ctx)]);
    return <LibrarySettings libraries={libraries} jobFolders={settings.jobFolders} />;
  },
};

export const panels: BlockPanels = {
  // No documents on the job yet: "+ Documents" in the Add more card.
  "job.addmore": async (props) => {
    const { ctx, job, area, singleArea } = props as typeof props & JobAddMorePanelProps;
    // The whole job's documents: offered on the job, not on each level.
    if (area && !singleArea) return null;
    if (!can(ctx, "documents.view") || !can(ctx, "documents.upload")) return null;
    const { total } = await documentsForJobPanel(ctx, job.id);
    return total ? null : <AddMoreChip href={`/documents/job/${job.id}`} label="Documents" />;
  },

  "job.area": async (props) => {
    const { ctx, job } = props as typeof props & JobAreaPanelProps;
    if (!can(ctx, "documents.view")) return null;
    const { total, recent } = await documentsForJobPanel(ctx, job.id);
    // No documents yet: no card (the Add more card has "+ Documents").
    if (!total) return null;
    return (
      <section className="overflow-hidden rounded-xl bg-card" aria-label="Documents">
        <CardLink href={`/documents/job/${job.id}`} icon={<FolderOpen className="size-5 text-primary" />} title="Documents" description={`${total} document${total === 1 ? "" : "s"}`} />
        {recent.length > 0 && (
          <ul className={rowLines}>
            {recent.map((item) => (
              <li key={item.id}>
                {/* A web link opens its site (Google Sheets…) straight away. */}
                <a
                  href={item.url ?? `/documents/doc/${item.id}`}
                  {...(item.url ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                  className="flex min-h-touch items-center gap-3 px-4 py-2 hover:bg-hover"
                >
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">{item.title}</span>
                  {item.url && <ExternalLink aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />}
                  {item.status === "PENDING" && <span className="shrink-0 text-xs text-muted-foreground">Getting ready…</span>}
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  },

  // Settings › Storage: Recently deleted documents (people who can delete them).
  "storage.deleted": async ({ ctx }) => {
    if (!can(ctx, "documents.delete")) return null;
    const [rows, settings] = await Promise.all([listDeleted(ctx), getStorageSettings()]);
    if (!rows.length) return null;
    return <DeletedDocuments initial={json<DeletedDocumentJson[]>(rows)} days={settings.deletedDays} />;
  },
};

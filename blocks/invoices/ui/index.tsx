// Invoice pages and the card on job pages (docs/invoices-block.md).
//   /invoices               the list
//   /invoices/<id>          one invoice: the draft editor, or what was sent
//   /invoices/<id>/pdf      its PDF, inside Grid
//   /invoices/settings      Settings › Invoicing
//   panel "job.top"         the job's invoices and New invoice
//   /i/<token>              the files link (public; rewrites to /p/invoices/i/<token>, §3d)

import { can, isHttpError, notFound } from "@grid/core";
import type { BlockHomeWidgets, BlockPages, BlockPanels, PublicPages } from "@grid/ui";
import type { JobTopPanelProps } from "@grid/block-projects";
import { getInvoice, getSettings, invoicesForJob, listInvoices } from "../service";
import { InvoicePage } from "./InvoicePage";
import { InvoicePdf } from "./InvoicePdf";
import { InvoiceSettings } from "./InvoiceSettings";
import { InvoicesList } from "./InvoicesList";
import { JobInvoices } from "./JobInvoices";
import { EarningsWidget } from "./EarningsWidget";
import { FilesCodeBox, FilesPage, type LockedFilesJson, type OpenFilesJson } from "./FilesLink";
import type { InvoiceJson, InvoiceListJson, SettingsJson } from "./shared";

/** Dates → strings, the way they reach a client component anyway. */
const json = <T,>(value: unknown): T => JSON.parse(JSON.stringify(value)) as T;

export const pages: BlockPages = {
  settings: async ({ ctx }) => {
    if (!can(ctx, "invoices.settings")) return <p>Only the Owner can change the invoicing settings.</p>;
    return <InvoiceSettings initial={json<SettingsJson>(await getSettings(ctx))} />;
  },
  "": async ({ ctx, params: [id, sub] }) => {
    if (!can(ctx, "invoices.view")) throw notFound("Page not found");
    if (!id) return <InvoicesList initial={json<InvoiceListJson>(await listInvoices(ctx, { tab: "unpaid" }))} />;
    if (sub === "pdf") {
      await getInvoice(ctx, id);
      return <InvoicePdf invoiceId={id} />;
    }
    if (sub) throw notFound("Page not found");
    return <InvoicePage initial={json<InvoiceJson>(await getInvoice(ctx, id))} canEdit={can(ctx, "invoices.create")} canSend={can(ctx, "invoices.send")} canDelete={can(ctx, "invoices.delete")} canAddMaterials={can(ctx, "materials.manage")} />;
  },
};

export const panels: BlockPanels = {
  // With the money cards, under the Quote card (moved from job.top, Dec 2026).
  "job.money": async (props) => {
    const { ctx, job } = props as typeof props & JobTopPanelProps;
    // A quote's job isn't work yet.
    if (job.status === "QUOTING" || job.status === "NOT_WON") return null;
    if (!can(ctx, "invoices.view")) return null;
    const invoices = await invoicesForJob(ctx, job.id);
    const canCreate = can(ctx, "invoices.create") && !job.archived;
    // Nothing yet and nobody here can make one: say nothing.
    if (!invoices.rows.length && !canCreate) return null;
    return <JobInvoices jobId={job.id} initial={json<InvoiceListJson>(invoices)} canCreate={canCreate} finished={job.status === "COMPLETED"} />;
  },
};

// Home widgets (docs/home-widgets.md).
export const homeWidgets: BlockHomeWidgets = {
  // Invoices paid in full this week, against the weekly goal.
  "invoices.earnings": EarningsWidget,
};

/** The files link, /i/<token> (docs/invoices-block.md §3d): the code box, then the invoice and its files. */
export const publicPages: PublicPages = {
  i: async ({ params: [token] }) => {
    const [{ openFilesLink }, { cookies, headers }] = await Promise.all([import("../files-link"), import("next/headers")]);
    const [cookieStore, requestHeaders] = await Promise.all([cookies(), headers()]);
    const who = {
      ip: requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() || requestHeaders.get("x-real-ip") || null,
      userAgent: requestHeaders.get("user-agent"),
    };
    try {
      const view = await openFilesLink(token ?? "", (name) => cookieStore.get(name)?.value, who);
      return view.locked ? <FilesCodeBox view={json<LockedFilesJson>(view)} /> : <FilesPage view={json<OpenFilesJson>(view)} />;
    } catch (error) {
      if (!isHttpError(error) || error.status !== 404) throw error;
      return (
        <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-2 px-4 py-10">
          <h1 className="text-xl font-bold">This link isn&apos;t working</h1>
          <p className="text-muted-foreground">It may have been turned off or run out. Ask whoever sent it for a new link.</p>
        </main>
      );
    }
  },
};

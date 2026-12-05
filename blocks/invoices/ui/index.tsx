// Invoice pages and the card on job pages (docs/invoices-block.md).
//   /invoices               the list
//   /invoices/<id>          one invoice: the draft editor, or what was sent
//   /invoices/<id>/pdf      its PDF, inside Grid
//   /invoices/settings      Settings › Invoicing
//   panel "job.top"         the job's invoices and New invoice

import { can, notFound } from "@grid/core";
import type { BlockHomeWidgets, BlockPages, BlockPanels } from "@grid/ui";
import type { JobTopPanelProps } from "@grid/block-projects";
import { getInvoice, getSettings, invoicesForJob, listInvoices } from "../service";
import { InvoicePage } from "./InvoicePage";
import { InvoicePdf } from "./InvoicePdf";
import { InvoiceSettings } from "./InvoiceSettings";
import { InvoicesList } from "./InvoicesList";
import { JobInvoices } from "./JobInvoices";
import { EarningsWidget } from "./EarningsWidget";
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
  "job.top": async (props) => {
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

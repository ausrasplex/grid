// THE list of blocks compiled into this build. Each stage of the build
// adds lines here — that's the only app change a new block needs
// (plus its package in apps/web/package.json and next.config.ts).

import "server-only";
import { BlockRegistry, configureApp, type AppServices, type MailSender, type OutgoingMail } from "@grid/core";
import { Fragment, type ReactNode } from "react";
import type { RequestContext } from "@grid/core";
import type { BlockHomeWidgets, BlockPages, BlockPanels, HomeWidgetProps, PublicPages } from "@grid/ui";
import type { HomeWidgetToDraw } from "@grid/block-home";
import { db, setAuditOrigin } from "@grid/db";
import { requestOrigin } from "@/lib/request-origin";

import users from "@grid/block-users/block";
import companies from "@grid/block-companies/block";
import clients from "@grid/block-clients/block";
import materials from "@grid/block-materials/block";
import credentials from "@grid/block-credentials/block";
import themes from "@grid/block-themes/block";
import sites from "@grid/block-sites/block";
import projects from "@grid/block-projects/block";
import photos from "@grid/block-photos/block";
import templates from "@grid/block-templates/block";
import signatures from "@grid/block-signatures/block";
import quotes from "@grid/block-quotes/block";
import kits from "@grid/block-kits/block";
import plans from "@grid/block-plans/block";
import markups from "@grid/block-markups/block";
import documents from "@grid/block-documents/block";
import signoffs from "@grid/block-signoffs/block";
import checklists from "@grid/block-checklists/block";
import scheduling from "@grid/block-scheduling/block";
import sending from "@grid/block-sending/block";
import home from "@grid/block-home/block";
import handover from "@grid/block-handover/block";
import analytics from "@grid/block-analytics/block";
import assets from "@grid/block-assets/block";
import workerassets from "@grid/block-workerassets/block";
import invoices from "@grid/block-invoices/block";
import xero from "@grid/block-xero/block";
import reports from "@grid/block-reports/block";
import standards from "@grid/block-standards/block";

const definitions = [users, companies, themes, clients, materials, credentials, workerassets, sites, projects, plans, markups, photos, templates, signatures, quotes, kits, documents, signoffs, checklists, handover, assets, invoices, xero, scheduling, sending, home, analytics, reports, standards];

/** Lazy page loaders, keyed by block id. */
export const blockPages: Record<string, () => Promise<BlockPages>> = {
  users: async () => (await import("@grid/block-users/ui")).pages,
  companies: async () => (await import("@grid/block-companies/ui")).pages,
  clients: async () => (await import("@grid/block-clients/ui")).pages,
  materials: async () => (await import("@grid/block-materials/ui")).pages,
  credentials: async () => (await import("@grid/block-credentials/ui")).pages,
  workerassets: async () => (await import("@grid/block-workerassets/ui")).pages,
  themes: async () => (await import("@grid/block-themes/ui")).pages,
  sites: async () => (await import("@grid/block-sites/ui")).pages,
  projects: async () => (await import("@grid/block-projects/ui")).pages,
  photos: async () => (await import("@grid/block-photos/ui")).pages,
  templates: async () => (await import("@grid/block-templates/ui")).pages,
  quotes: async () => (await import("@grid/block-quotes/ui")).pages,
  kits: async () => (await import("@grid/block-kits/ui")).pages,
  plans: async () => (await import("@grid/block-plans/ui")).pages,
  documents: async () => (await import("@grid/block-documents/ui")).pages,
  markups: async () => (await import("@grid/block-markups/ui")).pages,
  handover: async () => (await import("@grid/block-handover/ui")).pages,
  analytics: async () => (await import("@grid/block-analytics/ui")).pages,
  assets: async () => (await import("@grid/block-assets/ui")).pages,
  invoices: async () => (await import("@grid/block-invoices/ui")).pages,
  xero: async () => (await import("@grid/block-xero/ui")).pages,
  scheduling: async () => (await import("@grid/block-scheduling/ui")).pages,
  sending: async () => (await import("@grid/block-sending/ui")).pages,
  checklists: async () => (await import("@grid/block-checklists/ui")).pages,
  reports: async () => (await import("@grid/block-reports/ui")).pages,
  standards: async () => (await import("@grid/block-standards/ui")).pages,
};

/** Lazy loaders for pages people see without signing in (/p/<block>/...). */
export const blockPublicPages: Record<string, () => Promise<PublicPages>> = {
  signatures: async () => (await import("@grid/block-signatures/ui")).publicPages,
  quotes: async () => (await import("@grid/block-quotes/ui")).publicPages,
  plans: async () => (await import("@grid/block-plans/ui")).publicPages,
  handover: async () => (await import("@grid/block-handover/ui")).publicPages,
  credentials: async () => (await import("@grid/block-credentials/ui")).publicPages,
  workerassets: async () => (await import("@grid/block-workerassets/ui")).publicPages,
  invoices: async () => (await import("@grid/block-invoices/ui")).publicPages,
};

/** Lazy panel loaders (pieces a block shows on other blocks' pages), keyed by block id. */
export const blockPanels: Record<string, () => Promise<BlockPanels>> = {
  credentials: async () => (await import("@grid/block-credentials/ui")).panels,
  workerassets: async () => (await import("@grid/block-workerassets/ui")).panels,
  projects: async () => (await import("@grid/block-projects/ui")).panels,
  photos: async () => (await import("@grid/block-photos/ui")).panels,
  plans: async () => (await import("@grid/block-plans/ui")).panels,
  markups: async () => (await import("@grid/block-markups/ui")).panels,
  quotes: async () => (await import("@grid/block-quotes/ui")).panels,
  kits: async () => (await import("@grid/block-kits/ui")).panels,
  documents: async () => (await import("@grid/block-documents/ui")).panels,
  signoffs: async () => (await import("@grid/block-signoffs/ui")).panels,
  checklists: async () => (await import("@grid/block-checklists/ui")).panels,
  scheduling: async () => (await import("@grid/block-scheduling/ui")).panels,
  handover: async () => (await import("@grid/block-handover/ui")).panels,
  assets: async () => (await import("@grid/block-assets/ui")).panels,
  invoices: async () => (await import("@grid/block-invoices/ui")).panels,
  reports: async () => (await import("@grid/block-reports/ui")).panels,
  standards: async () => (await import("@grid/block-standards/ui")).panels,
};

/** Lazy Home widget loaders (docs/home-widgets.md), keyed by block id. */
export const blockHomeWidgets: Record<string, () => Promise<BlockHomeWidgets>> = {
  home: async () => (await import("@grid/block-home/ui")).homeWidgets,
  projects: async () => (await import("@grid/block-projects/ui")).homeWidgets,
  scheduling: async () => (await import("@grid/block-scheduling/ui")).homeWidgets,
  quotes: async () => (await import("@grid/block-quotes/ui")).homeWidgets,
  invoices: async () => (await import("@grid/block-invoices/ui")).homeWidgets,
  credentials: async () => (await import("@grid/block-credentials/ui")).homeWidgets,
  assets: async () => (await import("@grid/block-assets/ui")).homeWidgets,
  analytics: async () => (await import("@grid/block-analytics/ui")).homeWidgets,
};

/**
 * Draws Home's widgets, in order. Each runs on its own: one failing shows
 * "Couldn't load this widget" and goes in the log, and the rest of Home
 * still works. Who may see what was already checked (homeLayout).
 */
export async function drawHomeWidgets(
  ctx: RequestContext,
  widgets: HomeWidgetToDraw[],
  look: HomeWidgetProps["look"],
): Promise<{ widget: HomeWidgetToDraw; node: ReactNode | null }[]> {
  const widgetKeysOnHome = new Set(widgets.map((widget) => widget.widgetKey));
  const panels = async (slot: string) => (await resolvePanels(ctx, slot, {})).map((panel) => <Fragment key={panel.blockId}>{panel.node}</Fragment>);
  return Promise.all(
    widgets.map(async (widget) => {
      const load = blockHomeWidgets[widget.blockId];
      const Widget = load ? (await load())[widget.widgetKey] : undefined;
      if (!Widget) {
        console.error(`[home] no drawing for widget "${widget.widgetKey}" (add it to the Block's ui homeWidgets and blockHomeWidgets)`);
        return { widget, node: null };
      }
      const node = await Promise.resolve(
        Widget({ ctx, placementId: widget.placementId, title: widget.title, settings: widget.settings, companySettings: widget.companySettings, size: widget.size, look, widgetKeysOnHome, panels }),
      ).catch((error: unknown) => {
        console.error(`[home] widget "${widget.widgetKey}" failed`, error);
        return null;
      });
      return { widget, node };
    }),
  );
}

/** Renders the panels every switched-on block offers for a slot, in block order. */
export async function renderPanels(ctx: RequestContext, slot: string, props: Record<string, unknown>): Promise<ReactNode[]> {
  const out: ReactNode[] = [];
  for (const block of registry.blocks) {
    const load = blockPanels[block.id];
    if (!load || !(block.required || ctx.enabledBlocks.has(block.id))) continue;
    const Panel = (await load())[slot];
    if (Panel) out.push(<Panel key={block.id} ctx={ctx} {...props} />);
  }
  return out;
}

/**
 * Like renderPanels, but runs each panel now and leaves out the ones with
 * nothing to show (null), so a page can count them or hide an empty card
 * (Home's tiles and "Needs attention"). Only for panels without hooks.
 */
export async function resolvePanels(ctx: RequestContext, slot: string, props: Record<string, unknown>): Promise<{ blockId: string; node: ReactNode }[]> {
  const out: { blockId: string; node: ReactNode }[] = [];
  for (const block of registry.blocks) {
    const load = blockPanels[block.id];
    if (!load || !(block.required || ctx.enabledBlocks.has(block.id))) continue;
    const Panel = (await load())[slot];
    if (!Panel) continue;
    // One Block's tile failing mustn't take the whole page down: leave it
    // out and put the error in the log (Unraid › Grid › Logs).
    const node = await Promise.resolve(Panel({ ctx, ...props })).catch((error: unknown) => {
      console.error(`[panels] ${block.id} "${slot}" failed`, error);
      return null;
    });
    if (node !== null && node !== undefined && node !== false) out.push({ blockId: block.id, node });
  }
  return out;
}

function boot(): AppServices {
  // Every audit entry records the IP and device of the request that made it.
  setAuditOrigin(requestOrigin);
  const registry = new BlockRegistry(definitions);
  // Event handlers only run for blocks the company has switched on.
  const events = registry.createEventBus(async (blockId, companyId) => {
    const definition = registry.get(blockId);
    if (!definition || definition.required || !companyId) return !!definition?.required;
    const rows = await db.companyBlock.findMany({ where: { companyId, enabled: true }, select: { blockId: true } });
    return registry.effectiveEnabled(rows.map((row) => row.blockId)).has(blockId);
  });
  // Imported lazily: mail.ts is server-only and pulls in nodemailer.
  const mail = {
    configured: async (sender?: MailSender) => (await import("./lib/mail")).emailConfigured(sender),
    send: async (mail: OutgoingMail, sender: MailSender) => (await import("./lib/mail")).sendMail(mail, sender),
  };
  const jobs = {
    send: async (name: string, data: Record<string, unknown>) => (await import("./lib/jobs")).sendJob(name, data),
  };
  const services = { registry, events, mail, jobs };
  configureApp(services);
  return services;
}

// One instance per server process (survives Next.js dev hot reloads).
const globalStore = globalThis as unknown as { __grid?: AppServices };
export const services: AppServices = globalStore.__grid ?? boot();
globalStore.__grid = services;
configureApp(services);

export const registry = services.registry;

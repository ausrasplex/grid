import type { ReactNode } from "react";
import type { RequestContext, WidgetSettings, WidgetSize } from "@grid/core";

/**
 * Renders every enabled block's panel for a slot, e.g. "job.area" (the
 * photos, plans… shown on a job for the area you're in). Lets a core page
 * show content from optional blocks without importing them.
 */
export type PanelRenderer = (slot: string, props: Record<string, unknown>) => Promise<ReactNode[]>;

/**
 * A page a block contributes. Rendered by the app at /<blockId>/<path>.
 * Pages are server components; interactive parts are client components
 * that call the block's API through api()/useApi().
 */
export type BlockPage = (props: { ctx: RequestContext; params: string[]; panels: PanelRenderer }) => ReactNode | Promise<ReactNode>;

/** What each block's "./ui" export provides: path ("" = index) -> page. */
export type BlockPages = Record<string, BlockPage>;

/** A panel a block puts into another block's page (server component). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type BlockPanel = (props: { ctx: RequestContext } & Record<string, any>) => ReactNode | Promise<ReactNode>;

/** What a block's "./ui" may also export as `panels`: slot -> panel. */
export type BlockPanels = Record<string, BlockPanel>;

/** A page for people who aren't signed in (customer links, verify). Rendered at /p/<blockId>/<path>. */
export type PublicPage = (props: { params: string[] }) => ReactNode | Promise<ReactNode>;

/** What a block's "./ui" may also export as `publicPages`: path -> page. */
export type PublicPages = Record<string, PublicPage>;

/** What Home passes a widget it draws (docs/home-widgets.md). */
export interface HomeWidgetProps {
  ctx: RequestContext;
  /** This copy's own id ("<widgetKey>" on the built-in Home). */
  placementId: string;
  /** This copy's title: the name the person gave it, else the widget's own. */
  title: string;
  /** This copy's settings, already checked and filled with defaults. */
  settings: WidgetSettings;
  /** The business's settings for this widget (set by the Owner), checked. */
  companySettings: WidgetSettings;
  size: WidgetSize;
  /** The shapes to draw in: Grid's flat cards or Soft's rounded ones. */
  look: "grid" | "soft";
  /** Every widget key on this person's Home, so a widget can skip what another already shows. */
  widgetKeysOnHome: ReadonlySet<string>;
  /** Other Blocks' panels for a slot that have something to show (Needs attention gathers "home.attention"). */
  panels: (slot: string) => Promise<ReactNode[]>;
}

/**
 * A widget on Home (server component). It always draws something: when
 * there's nothing to show, it says so ("No visits today"), because the person
 * chose to put it there. The one exception: return `false` when another
 * widget on this Home already shows it (On site now's greeting heads Today).
 * Run straight away, so it can't use hooks.
 */
export type HomeWidget = (props: HomeWidgetProps) => ReactNode | Promise<ReactNode>;

/** What a block's "./ui" may also export as `homeWidgets`: widget id -> widget. */
export type BlockHomeWidgets = Record<string, HomeWidget>;

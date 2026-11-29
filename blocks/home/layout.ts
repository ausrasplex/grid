// Working out someone's Home from what's saved (docs/home-widgets.md).
// No database here, so it can be tested on its own.

import { canSeeWidget, cleanWidgetSettings, widgetSize, widgetTitle, type BlockRegistry, type RequestContext, type WidgetSettings, type WidgetSize } from "@grid/core";

/** A widget as saved: someone's own, the business default, or Grid's built-in Home. */
export interface SavedPlacement {
  /** Null for the built-in Home (nothing saved yet). */
  id: string | null;
  widgetKey: string;
  customTitle?: string | null;
  size: unknown;
  widgetSettings: unknown;
}

/** One widget ready to draw. */
export interface HomeWidgetToDraw {
  /** Its own id when saved; else "<widgetKey>" (the built-in Home has one of each). */
  placementId: string;
  widgetKey: string;
  blockId: string;
  title: string;
  customTitle: string | null;
  size: WidgetSize;
  settings: WidgetSettings;
  companySettings: WidgetSettings;
}

/** The Owner's choices per widget (CompanyHomeWidgetSetting rows). */
export type CompanyWidgetChoices = ReadonlyMap<string, { isEnabled: boolean; companyWidgetSettings: unknown }>;

/**
 * Leaves out what this person can't see (widget gone from Grid, Block off,
 * switched off by the Owner, no permission, team/solo rules), keeps one copy
 * of single-copy widgets, and fills in titles, sizes and checked settings.
 * Order is kept as given.
 */
export function widgetsToDraw(
  registry: BlockRegistry,
  ctx: Pick<RequestContext, "permissions" | "enabledBlocks" | "solo">,
  placements: readonly SavedPlacement[],
  companyChoices: CompanyWidgetChoices,
): HomeWidgetToDraw[] {
  const drawn: HomeWidgetToDraw[] = [];
  const singleCopiesSeen = new Set<string>();
  for (const placement of placements) {
    const widget = registry.homeWidget(placement.widgetKey);
    if (!widget || !canSeeWidget(widget, ctx)) continue;
    const choice = companyChoices.get(widget.id);
    if (choice && !choice.isEnabled) continue;
    if (!widget.allowsMultipleCopies) {
      if (singleCopiesSeen.has(widget.id)) continue;
      singleCopiesSeen.add(widget.id);
    }
    const settings = cleanWidgetSettings(widget.settings, placement.widgetSettings);
    drawn.push({
      placementId: placement.id ?? widget.id,
      widgetKey: widget.id,
      blockId: widget.blockId,
      title: widgetTitle(widget, settings, placement.customTitle),
      customTitle: placement.customTitle?.trim() || null,
      size: widgetSize(widget, placement.size),
      settings,
      companySettings: cleanWidgetSettings(widget.companySettings, choice?.companyWidgetSettings),
    });
  }
  return drawn;
}

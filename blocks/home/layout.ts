// Working out someone's Home from what's saved (docs/home-widgets.md).
// No database here, so it can be tested on its own.

import {
  canSeeWidget,
  cleanWidgetSettings,
  widgetSize,
  widgetSizes,
  widgetTitle,
  type BlockRegistry,
  type RequestContext,
  type WidgetSettingDef,
  type WidgetSettings,
  type WidgetSize,
} from "@grid/core";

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

/** One kind of widget in the Add sheet. */
export interface WidgetChoice {
  widgetKey: string;
  blockId: string;
  blockName: string;
  name: string;
  description: string;
  icon: string;
  allowsMultipleCopies: boolean;
  sizes: WidgetSize[];
  defaultSize: WidgetSize;
  settings: WidgetSettingDef[];
  /** "locked": its Block is off for the business ("Add Quotes from the Store to unlock"). */
  status: "available" | "locked";
}

/**
 * What the Add sheet offers: every widget this person could see, and the
 * widgets of Blocks that are off as locked. Leaves out what the Owner
 * switched off and what this person isn't allowed to see.
 */
export function widgetChoices(
  registry: BlockRegistry,
  ctx: Pick<RequestContext, "permissions" | "enabledBlocks" | "solo">,
  companyChoices: CompanyWidgetChoices,
): WidgetChoice[] {
  const choices: WidgetChoice[] = [];
  for (const widget of registry.allHomeWidgets()) {
    if (companyChoices.get(widget.id)?.isEnabled === false) continue;
    const blockIsOn = ctx.enabledBlocks.has(widget.blockId);
    // A Block that's off has no permissions yet, so only the team/solo rules can rule out a locked widget.
    const visible = blockIsOn ? canSeeWidget(widget, ctx) : canSeeWidget({ ...widget, permission: undefined }, { ...ctx, enabledBlocks: new Set([widget.blockId]) });
    if (!visible) continue;
    choices.push({
      widgetKey: widget.id,
      blockId: widget.blockId,
      blockName: widget.blockName,
      name: widget.name,
      description: widget.description,
      icon: widget.icon,
      allowsMultipleCopies: !!widget.allowsMultipleCopies,
      sizes: widgetSizes(widget),
      defaultSize: widget.defaultSize,
      settings: widget.settings ?? [],
      status: blockIsOn ? "available" : "locked",
    });
  }
  return choices;
}

/** A widget sent by edit mode when the person presses Done. */
export interface PlacementToSave {
  /** Its saved id when it was already on their own Home; null for new ones. */
  id: string | null;
  widgetKey: string;
  customTitle: string | null;
  size: WidgetSize;
  widgetSettings: WidgetSettings;
}

/** Longest name a person can give a widget. */
export const CUSTOM_TITLE_LIMIT = 60;

/**
 * Checks what edit mode sent: drops widgets this person can't put on Home
 * (gone, Block off, switched off, not allowed), second copies of single-copy
 * widgets and sizes the widget doesn't come in; checks settings; trims names.
 */
export function placementsToSave(
  registry: BlockRegistry,
  ctx: Pick<RequestContext, "permissions" | "enabledBlocks" | "solo">,
  sent: readonly { id?: string | null; widgetKey: string; customTitle?: string | null; size?: unknown; widgetSettings?: unknown }[],
  companyChoices: CompanyWidgetChoices,
): PlacementToSave[] {
  const kept: PlacementToSave[] = [];
  const singleCopiesSeen = new Set<string>();
  for (const placement of sent) {
    const widget = registry.homeWidget(placement.widgetKey);
    if (!widget || !canSeeWidget(widget, ctx) || companyChoices.get(widget.id)?.isEnabled === false) continue;
    if (!widget.allowsMultipleCopies) {
      if (singleCopiesSeen.has(widget.id)) continue;
      singleCopiesSeen.add(widget.id);
    }
    const customTitle = placement.customTitle?.trim().slice(0, CUSTOM_TITLE_LIMIT) || null;
    kept.push({
      id: placement.id ?? null,
      widgetKey: widget.id,
      // A name the same as the widget's own isn't a name of its own.
      customTitle: customTitle && customTitle !== widget.name ? customTitle : null,
      size: widgetSize(widget, placement.size),
      widgetSettings: cleanWidgetSettings(widget.settings, placement.widgetSettings),
    });
  }
  return kept;
}

/** One widget in Settings › Widgets: the Owner's switch and its business-wide settings. */
export interface WidgetSwitch {
  widgetKey: string;
  blockName: string;
  name: string;
  description: string;
  icon: string;
  /** False when its Block is off for the business (the switch still saves, for when it's added). */
  blockIsOn: boolean;
  isEnabled: boolean;
  companySettings: WidgetSettingDef[];
  /** Saved values, checked; defaults where nothing's saved. */
  companySettingValues: WidgetSettings;
}

/** Every widget in Grid, with the business's switch and settings for it. */
export function widgetSwitches(registry: BlockRegistry, ctx: Pick<RequestContext, "enabledBlocks">, companyChoices: CompanyWidgetChoices): WidgetSwitch[] {
  return registry.allHomeWidgets().map((widget) => {
    const choice = companyChoices.get(widget.id);
    return {
      widgetKey: widget.id,
      blockName: widget.blockName,
      name: widget.name,
      description: widget.description,
      icon: widget.icon,
      blockIsOn: ctx.enabledBlocks.has(widget.blockId),
      isEnabled: choice?.isEnabled ?? true,
      companySettings: widget.companySettings ?? [],
      companySettingValues: cleanWidgetSettings(widget.companySettings, choice?.companyWidgetSettings),
    };
  });
}

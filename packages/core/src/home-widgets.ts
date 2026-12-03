// Home widgets (docs/home-widgets.md): what a Block can put on Home.
// A Block lists its widget types in its manifest (`homeWidgets`); the
// drawing lives in the Block's ui export (`homeWidgets`, keyed by id).
// Nothing here touches the database, so it's safe in any manifest.

import type { Permission, RequestContext } from "./block.ts";

/**
 * normal: one column; wide: two; full: the whole row (three columns on
 * desktop, two on tablets). Phones show every widget full width.
 */
export type WidgetSize = "normal" | "wide" | "full";
export const WIDGET_SIZES: readonly WidgetSize[] = ["normal", "wide", "full"];

/** How many columns each size takes, at most (Home's grid has three on desktop). */
export const WIDGET_SIZE_COLUMNS: Record<WidgetSize, number> = { normal: 1, wide: 2, full: 3 };

/** One setting a widget offers: per copy (⋯ → Settings) or per business (Settings → Widgets). */
export interface WidgetSettingDef {
  /** "dateRange", "topListLimit", "weeklyEarningsGoal". */
  key: string;
  label: string;
  /** "money" is whole cents, like everywhere else in Grid. */
  type: "choice" | "number" | "money" | "toggle";
  /** For "choice": the values allowed. */
  options?: { value: string | number; label: string }[];
  /** For "number" and "money": the smallest and largest allowed. */
  minimum?: number;
  maximum?: number;
  /** Used when nothing is saved or what's saved isn't allowed. Null means "not set" (a goal nobody has set). */
  defaultValue: string | number | boolean | null;
}

/** A kind of widget a Block offers on Home. */
export interface HomeWidgetDef {
  /** "<block>.<name>", e.g. "quotes.earnings". Never renamed once shipped: saved layouts point at it. */
  id: string;
  /** "This week's earnings". */
  name: string;
  /** One line for the Add sheet. */
  description: string;
  icon: string;
  /** Not shown, and its data never worked out, without it. */
  permission?: Permission;
  /** Can be put on Home more than once (each copy with its own settings). Default false. */
  allowsMultipleCopies?: boolean;
  /** Sizes it can be (every widget can be "full" as well). Phones show every widget full width. */
  sizes: WidgetSize[];
  defaultSize: WidgetSize;
  /** Settings each copy has. */
  settings?: WidgetSettingDef[];
  /** Settings for the whole business, set by the Owner. */
  companySettings?: WidgetSettingDef[];
  /** The title of a copy, from its settings ("Top suburbs · This month"). Default: `name`. */
  titleFor?: (settings: WidgetSettings) => string;
  /** In Grid's built-in Home, and where (lower first). Leave out to only offer it in Add widget. */
  defaultOrder?: number;
  /** Same as MenuItem: hidden while the business is solo, or only shown then. */
  teamOnly?: boolean;
  soloOnly?: boolean;
}

export type WidgetSettings = Record<string, string | number | boolean | null>;

/** Top lists on widgets and Analytics tiles (docs blocks/analytics-block-plan.md). */
export const defaultTopListLimit = 3;
export const topListLimitOptions = [3, 5, 10] as const;

/** "Top: N", the same on every widget that shows a ranked list. */
export const topListLimitSetting: WidgetSettingDef = {
  key: "topListLimit",
  label: "Show the top",
  type: "choice",
  options: topListLimitOptions.map((limit) => ({ value: limit, label: String(limit) })),
  defaultValue: defaultTopListLimit,
};

/** The date ranges every widget offers, so they all read the same. Weeks start Monday; the financial year runs July to June. */
export const dateRangeSetting: WidgetSettingDef = {
  key: "dateRange",
  label: "Dates",
  type: "choice",
  options: [
    { value: "thisWeek", label: "This week" },
    { value: "thisMonth", label: "This month" },
    { value: "thisQuarter", label: "This quarter" },
    { value: "thisFinancialYear", label: "This financial year" },
  ],
  defaultValue: "thisWeek",
};

/**
 * Settings as saved, checked against what the widget offers: unknown keys
 * dropped, anything not allowed swapped for the default. Blocks never need
 * to check widget settings themselves.
 */
export function cleanWidgetSettings(definitions: readonly WidgetSettingDef[] | undefined, saved: unknown): WidgetSettings {
  const savedValues = saved && typeof saved === "object" && !Array.isArray(saved) ? (saved as Record<string, unknown>) : {};
  const cleaned: WidgetSettings = {};
  for (const definition of definitions ?? []) {
    const value = savedValues[definition.key];
    cleaned[definition.key] = isAllowedSetting(definition, value) ? (value as WidgetSettings[string]) : definition.defaultValue;
  }
  return cleaned;
}

/** Whether a value is one this setting allows. */
export function isAllowedSetting(definition: WidgetSettingDef, value: unknown): boolean {
  if (value === undefined) return false;
  if (value === null) return definition.defaultValue === null;
  switch (definition.type) {
    case "choice":
      return (definition.options ?? []).some((option) => option.value === value);
    case "toggle":
      return typeof value === "boolean";
    case "number":
    case "money": {
      if (typeof value !== "number" || !Number.isFinite(value)) return false;
      if (definition.type === "money" && !Number.isInteger(value)) return false;
      if (definition.minimum !== undefined && value < definition.minimum) return false;
      if (definition.maximum !== undefined && value > definition.maximum) return false;
      return true;
    }
  }
}

/** A copy's title: the name the person gave it, else the widget's own words for its settings. */
export function widgetTitle(widget: HomeWidgetDef, settings: WidgetSettings, customTitle?: string | null): string {
  const ownTitle = customTitle?.trim();
  if (ownTitle) return ownTitle;
  return widget.titleFor ? widget.titleFor(settings) : widget.name;
}

/**
 * The sizes a copy can be: the widget's own, and full width for every
 * widget (decided Dec 2026), smallest first.
 */
export function widgetSizes(widget: Pick<HomeWidgetDef, "sizes">): WidgetSize[] {
  return WIDGET_SIZES.filter((size) => size === "full" || widget.sizes.includes(size));
}

/** The size to draw a copy at: what's saved if the widget allows it, else its default. */
export function widgetSize(widget: HomeWidgetDef, saved: unknown): WidgetSize {
  return widgetSizes(widget).includes(saved as WidgetSize) ? (saved as WidgetSize) : widget.defaultSize;
}

/**
 * Whether this person may see the widget at all in this business: its Block
 * is on, they have its permission, and the team/solo rules allow it.
 * (Whether the Owner switched it off is the home Block's to check.)
 */
export function canSeeWidget(
  widget: HomeWidgetDef & { blockId: string },
  ctx: Pick<RequestContext, "permissions" | "enabledBlocks" | "solo">,
): boolean {
  if (!ctx.enabledBlocks.has(widget.blockId)) return false;
  if (widget.permission && !ctx.permissions.has(widget.permission)) return false;
  if (widget.teamOnly && ctx.solo) return false;
  if (widget.soloOnly && !ctx.solo) return false;
  return true;
}

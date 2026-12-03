import { dateRangeSetting, defineBlock, topListLimitSetting, type WidgetSettingDef, type WidgetSettings } from "@grid/core";

// Analytics (docs/analytics-block.md): a few useful numbers about the
// business, worked out from what Grid already keeps. Each metric is a Home
// widget (Top: N and dates per widget, switched on/off in Settings ›
// Widgets); tapping one opens its full view at /analytics/<metric>/<range>.
// Nothing here asks anyone to enter anything.

/** Analytics widgets start on This month. */
const monthRange: WidgetSettingDef = { ...dateRangeSetting, defaultValue: "thisMonth" };

const rangeWords = (settings: WidgetSettings) => dateRangeSetting.options!.find((option) => option.value === settings.dateRange)?.label ?? "This month";

export default defineBlock({
  id: "analytics",
  name: "Analytics",
  version: "1.0.0",
  description: "Where your work comes from, which suburbs, jobs finished and how busy you are: widgets for Home, worked out from what Grid already has.",
  dependsOn: ["clients", "sites", "projects", "scheduling"],
  permissions: [
    // Owners and Admins only (no grants), until a team wants it (Settings › Roles).
    { key: "analytics.view", label: "See analytics", description: "Analytics widgets on Home and their full views: lead sources, suburbs, jobs finished, visits" },
  ],
  homeWidgets: [
    {
      id: "analytics.leadSources",
      name: "Lead sources",
      description: "Where jobs came from (Google, word of mouth…), top few with their share.",
      icon: "users",
      permission: "analytics.view",
      allowsMultipleCopies: true,
      sizes: ["normal", "wide"],
      defaultSize: "normal",
      settings: [monthRange, topListLimitSetting],
      titleFor: (settings) => `Lead sources · ${rangeWords(settings)}`,
    },
    {
      id: "analytics.newVsRepeat",
      name: "New vs repeat clients",
      description: "Clients with a job in the dates: first job with you, or back again.",
      icon: "users",
      permission: "analytics.view",
      allowsMultipleCopies: true,
      sizes: ["normal"],
      defaultSize: "normal",
      settings: [monthRange],
      titleFor: (settings) => `New vs repeat · ${rangeWords(settings)}`,
    },
    {
      id: "analytics.topSuburbs",
      name: "Top suburbs",
      description: "Suburbs with the most jobs.",
      icon: "pin",
      permission: "analytics.view",
      allowsMultipleCopies: true,
      sizes: ["normal", "wide"],
      defaultSize: "normal",
      settings: [monthRange, topListLimitSetting],
      titleFor: (settings) => `Top suburbs · ${rangeWords(settings)}`,
    },
    {
      id: "analytics.jobsCompleted",
      name: "Jobs finished",
      description: "Jobs marked finished, against the period before.",
      icon: "check",
      permission: "analytics.view",
      allowsMultipleCopies: true,
      sizes: ["normal"],
      defaultSize: "normal",
      settings: [{ ...dateRangeSetting, defaultValue: "thisWeek" }],
      titleFor: (settings) => `Jobs finished · ${rangeWords(settings)}`,
    },
    {
      id: "analytics.averageVisitsPerWeek",
      name: "Visits per week",
      description: "Average visits a week and across how many jobs; weeks away left out.",
      icon: "calendar",
      permission: "analytics.view",
      allowsMultipleCopies: true,
      sizes: ["normal"],
      defaultSize: "normal",
      settings: [monthRange],
      titleFor: (settings) => `Visits per week · ${rangeWords(settings)}`,
    },
    {
      id: "analytics.busiestDays",
      name: "Busiest days",
      description: "Days of the week with the most visits.",
      icon: "calendar",
      permission: "analytics.view",
      allowsMultipleCopies: true,
      sizes: ["normal"],
      defaultSize: "normal",
      settings: [monthRange, topListLimitSetting],
      titleFor: (settings) => `Busiest days · ${rangeWords(settings)}`,
    },
  ],
});

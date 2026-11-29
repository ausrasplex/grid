import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BlockRegistry,
  cleanWidgetSettings,
  canSeeWidget,
  dateRangeSetting,
  defineBlock,
  topListLimitSetting,
  widgetSize,
  widgetTitle,
  type HomeWidgetDef,
  type RequestContext,
  type WidgetSettingDef,
} from "../src/index.ts";

const home = defineBlock({
  id: "home",
  name: "Home",
  version: "1.0.0",
  required: true,
  homeWidgets: [
    { id: "home.shortcuts", name: "Shortcuts", description: "Links", icon: "link", sizes: ["normal"], defaultSize: "normal", defaultOrder: 80 },
    { id: "home.needsAttention", name: "Needs attention", description: "Rows", icon: "alert", sizes: ["normal", "wide"], defaultSize: "normal", defaultOrder: 40 },
  ],
});

const quotes = defineBlock({
  id: "quotes",
  name: "Quotes",
  version: "1.0.0",
  dependsOn: ["home"],
  permissions: [{ key: "quotes.earnings.view", label: "See earnings" }],
  homeWidgets: [
    {
      id: "quotes.earnings",
      name: "This week's earnings",
      description: "Money",
      icon: "dollar",
      permission: "quotes.earnings.view",
      sizes: ["normal", "wide"],
      defaultSize: "normal",
      defaultOrder: 70,
      companySettings: [{ key: "weeklyEarningsGoal", label: "Weekly goal", type: "money", minimum: 0, defaultValue: null }],
    },
    {
      id: "quotes.topClients",
      name: "Top clients",
      description: "Ranked",
      icon: "users",
      allowsMultipleCopies: true,
      sizes: ["normal"],
      defaultSize: "normal",
      settings: [dateRangeSetting, topListLimitSetting],
      titleFor: (settings) => `Top clients · ${dateRangeSetting.options!.find((option) => option.value === settings.dateRange)!.label}`,
    },
  ],
});

function ctx(over: Partial<RequestContext> = {}): RequestContext {
  return { userId: "u1", companyId: "c1", permissions: new Set(), enabledBlocks: new Set(["home"]), solo: true, ...over };
}

test("settings are checked against what the widget offers", () => {
  const definitions: WidgetSettingDef[] = [
    dateRangeSetting,
    topListLimitSetting,
    { key: "goal", label: "Goal", type: "money", minimum: 0, defaultValue: null },
    { key: "showGst", label: "Show GST", type: "toggle", defaultValue: true },
  ];
  assert.deepEqual(cleanWidgetSettings(definitions, {}), { dateRange: "thisWeek", topListLimit: 3, goal: null, showGst: true });
  assert.deepEqual(
    cleanWidgetSettings(definitions, { dateRange: "thisMonth", topListLimit: 10, goal: 600000, showGst: false, sneaky: "drop me" }),
    { dateRange: "thisMonth", topListLimit: 10, goal: 600000, showGst: false },
  );
  // Not allowed: swapped for the default.
  assert.deepEqual(
    cleanWidgetSettings(definitions, { dateRange: "forever", topListLimit: 7, goal: -5, showGst: "yes" }),
    { dateRange: "thisWeek", topListLimit: 3, goal: null, showGst: true },
  );
  // Money is whole cents.
  assert.equal(cleanWidgetSettings(definitions, { goal: 10.5 }).goal, null);
  // Rubbish in, defaults out.
  assert.deepEqual(cleanWidgetSettings([topListLimitSetting], "not an object"), { topListLimit: 3 });
  assert.deepEqual(cleanWidgetSettings(undefined, { anything: 1 }), {});
});

test("titles and sizes", () => {
  const registry = new BlockRegistry([home, quotes]);
  const topClients = registry.homeWidget("quotes.topClients")!;
  assert.equal(widgetTitle(topClients, { dateRange: "thisMonth" }), "Top clients · This month");
  assert.equal(widgetTitle(topClients, { dateRange: "thisMonth" }, "  Best customers "), "Best customers");
  assert.equal(widgetTitle(registry.homeWidget("home.shortcuts")!, {}), "Shortcuts");
  assert.equal(widgetSize(topClients, "wide"), "normal");
  assert.equal(widgetSize(registry.homeWidget("home.needsAttention")!, "wide"), "wide");
  assert.equal(widgetSize(registry.homeWidget("home.needsAttention")!, "huge"), "normal");
});

test("who can see a widget: Block on, permission, team or solo", () => {
  const registry = new BlockRegistry([home, quotes]);
  const earnings = registry.homeWidget("quotes.earnings")!;
  assert.equal(canSeeWidget(earnings, ctx()), false); // Quotes off
  assert.equal(canSeeWidget(earnings, ctx({ enabledBlocks: new Set(["home", "quotes"]) })), false); // no permission
  assert.equal(canSeeWidget(earnings, ctx({ enabledBlocks: new Set(["home", "quotes"]), permissions: new Set(["quotes.earnings.view"]) })), true);
  const teamWidget = { ...registry.homeWidget("home.shortcuts")!, teamOnly: true };
  assert.equal(canSeeWidget(teamWidget, ctx({ solo: true })), false);
  assert.equal(canSeeWidget(teamWidget, ctx({ solo: false })), true);
});

test("the built-in Home: default widgets someone can see, in order", () => {
  const registry = new BlockRegistry([home, quotes]);
  assert.deepEqual(
    registry.builtInHomeLayout(ctx()).map((placement) => placement.widgetKey),
    ["home.needsAttention", "home.shortcuts"],
  );
  const owner = ctx({ enabledBlocks: new Set(["home", "quotes"]), permissions: new Set(["quotes.earnings.view"]) });
  assert.deepEqual(registry.builtInHomeLayout(owner).map((placement) => placement.widgetKey), ["home.needsAttention", "quotes.earnings", "home.shortcuts"]);
  assert.equal(registry.allHomeWidgets().length, 4);
  assert.equal(registry.homeWidget("nope.nothing"), undefined);
});

test("widget mistakes are caught when Grid starts", () => {
  const blockWith = (widget: Partial<HomeWidgetDef>) =>
    defineBlock({
      id: "extra",
      name: "Extra",
      version: "1.0.0",
      homeWidgets: [{ id: "extra.thing", name: "Thing", description: "", icon: "x", sizes: ["normal"], defaultSize: "normal", ...widget }],
    });
  assert.throws(() => new BlockRegistry([home, blockWith({ id: "other.thing" })]), /must start with "extra\."/);
  assert.throws(() => new BlockRegistry([home, blockWith({ permission: "extra.secret" })]), /undeclared permission/);
  assert.throws(() => new BlockRegistry([home, blockWith({ defaultSize: "wide" })]), /isn't one of its sizes/);
  assert.throws(
    () => new BlockRegistry([home, blockWith({ settings: [{ key: "limit", label: "Limit", type: "choice", options: [{ value: 5, label: "5" }], defaultValue: 3 }] })]),
    /isn't allowed by its own options/,
  );
  assert.throws(() => new BlockRegistry([home, blockWith({ settings: [topListLimitSetting, topListLimitSetting] })]), /twice/);
  assert.throws(() => new BlockRegistry([home, quotes, blockWith({ id: "extra.thing" }), defineBlock({ id: "more", name: "More", version: "1.0.0", homeWidgets: [{ id: "more.thing", name: "", description: "", icon: "", sizes: [], defaultSize: "normal" }] })]), /odd sizes/);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { BlockRegistry, defineBlock, topListLimitSetting, type RequestContext } from "@grid/core";
import { widgetsToDraw, type SavedPlacement } from "../layout.ts";

const home = defineBlock({
  id: "home",
  name: "Home",
  version: "1.0.0",
  required: true,
  homeWidgets: [
    { id: "home.needsAttention", name: "Needs attention", description: "", icon: "bell", sizes: ["normal", "wide"], defaultSize: "normal", defaultOrder: 40 },
    { id: "home.shortcuts", name: "Shortcuts", description: "", icon: "link", sizes: ["normal"], defaultSize: "normal", defaultOrder: 80 },
  ],
});

const quotes = defineBlock({
  id: "quotes",
  name: "Quotes",
  version: "1.0.0",
  permissions: [{ key: "quotes.earnings.view", label: "See earnings" }],
  homeWidgets: [
    {
      id: "quotes.earnings",
      name: "This week's earnings",
      description: "",
      icon: "dollar",
      permission: "quotes.earnings.view",
      sizes: ["normal"],
      defaultSize: "normal",
      companySettings: [{ key: "weeklyEarningsGoal", label: "Weekly goal", type: "money", minimum: 0, defaultValue: null }],
    },
    {
      id: "quotes.topClients",
      name: "Top clients",
      description: "",
      icon: "users",
      allowsMultipleCopies: true,
      sizes: ["normal"],
      defaultSize: "normal",
      settings: [topListLimitSetting],
      titleFor: (settings) => `Top ${settings.topListLimit} clients`,
    },
  ],
});

const registry = new BlockRegistry([home, quotes]);
const owner: Pick<RequestContext, "permissions" | "enabledBlocks" | "solo"> = {
  permissions: new Set(["quotes.earnings.view"]),
  enabledBlocks: new Set(["home", "quotes"]),
  solo: true,
};
const placement = (id: string, widgetKey: string, extra: Partial<SavedPlacement> = {}): SavedPlacement => ({ id, widgetKey, size: "normal", widgetSettings: {}, ...extra });

test("draws what's saved, in order, with titles, sizes and checked settings", () => {
  const drawn = widgetsToDraw(
    registry,
    owner,
    [
      placement("p1", "home.needsAttention", { size: "wide" }),
      placement("p2", "quotes.topClients", { widgetSettings: { topListLimit: 5, junk: true } }),
      placement("p3", "quotes.topClients", { customTitle: "  Best clients ", widgetSettings: { topListLimit: 99 } }),
      placement("p4", "home.shortcuts", { size: "wide" }),
    ],
    new Map(),
  );
  assert.deepEqual(
    drawn.map((widget) => [widget.placementId, widget.title, widget.size, widget.settings]),
    [
      ["p1", "Needs attention", "wide", {}],
      ["p2", "Top 5 clients", "normal", { topListLimit: 5 }],
      ["p3", "Best clients", "normal", { topListLimit: 3 }],
      ["p4", "Shortcuts", "normal", {}], // Shortcuts can't be wide
    ],
  );
  assert.equal(drawn[0]!.blockId, "home");
});

test("leaves out widgets that are gone, off, switched off by the Owner or not allowed", () => {
  const saved = [placement("p1", "home.needsAttention"), placement("p2", "quotes.earnings"), placement("p3", "gone.widget"), placement("p4", "home.shortcuts")];
  const keys = (drawn: { widgetKey: string }[]) => drawn.map((widget) => widget.widgetKey);
  assert.deepEqual(keys(widgetsToDraw(registry, owner, saved, new Map())), ["home.needsAttention", "quotes.earnings", "home.shortcuts"]);
  // Quotes switched off for the business.
  assert.deepEqual(keys(widgetsToDraw(registry, { ...owner, enabledBlocks: new Set(["home"]) }, saved, new Map())), ["home.needsAttention", "home.shortcuts"]);
  // Someone without the earnings permission.
  assert.deepEqual(keys(widgetsToDraw(registry, { ...owner, permissions: new Set() }, saved, new Map())), ["home.needsAttention", "home.shortcuts"]);
  // The Owner switched Shortcuts off for everyone.
  const choices = new Map([["home.shortcuts", { isEnabled: false, companyWidgetSettings: {} }]]);
  assert.deepEqual(keys(widgetsToDraw(registry, owner, saved, choices)), ["home.needsAttention", "quotes.earnings"]);
});

test("single-copy widgets show once; copies are allowed where the widget says so", () => {
  const drawn = widgetsToDraw(
    registry,
    owner,
    [placement("p1", "home.shortcuts"), placement("p2", "home.shortcuts"), placement("p3", "quotes.topClients"), placement("p4", "quotes.topClients")],
    new Map(),
  );
  assert.deepEqual(drawn.map((widget) => widget.placementId), ["p1", "p3", "p4"]);
});

test("the business's settings come through, checked", () => {
  const choices = new Map([["quotes.earnings", { isEnabled: true, companyWidgetSettings: { weeklyEarningsGoal: 600000 } }]]);
  const [earnings] = widgetsToDraw(registry, owner, [placement("p1", "quotes.earnings")], choices);
  assert.deepEqual(earnings!.companySettings, { weeklyEarningsGoal: 600000 });
  const [unset] = widgetsToDraw(registry, owner, [placement("p1", "quotes.earnings")], new Map());
  assert.deepEqual(unset!.companySettings, { weeklyEarningsGoal: null });
});

test("the built-in Home has no saved ids: each widget's key stands in", () => {
  const drawn = widgetsToDraw(registry, owner, [{ id: null, widgetKey: "home.needsAttention", size: "normal", widgetSettings: {} }], new Map());
  assert.equal(drawn[0]!.placementId, "home.needsAttention");
});

test("the Add sheet: what this person could add, and locked widgets of Blocks that are off", async () => {
  const { widgetChoices } = await import("../layout.ts");
  const someone = { ...owner, enabledBlocks: new Set(["home"]), permissions: new Set<string>() };
  const choices = widgetChoices(registry, someone, new Map());
  assert.deepEqual(
    choices.map((choice) => [choice.widgetKey, choice.status]),
    [
      ["home.needsAttention", "available"],
      ["home.shortcuts", "available"],
      ["quotes.earnings", "locked"],
      ["quotes.topClients", "locked"],
    ],
  );
  // Quotes on but no permission for earnings: earnings isn't offered at all.
  const quotesOn = widgetChoices(registry, { ...someone, enabledBlocks: new Set(["home", "quotes"]) }, new Map());
  assert.deepEqual(quotesOn.map((choice) => choice.widgetKey), ["home.needsAttention", "home.shortcuts", "quotes.topClients"]);
  // Switched off by the Owner: not offered.
  const switchedOff = widgetChoices(registry, owner, new Map([["home.shortcuts", { isEnabled: false, companyWidgetSettings: {} }]]));
  assert.equal(switchedOff.some((choice) => choice.widgetKey === "home.shortcuts"), false);
  assert.deepEqual(switchedOff.find((choice) => choice.widgetKey === "quotes.topClients")!.settings.map((setting) => setting.key), ["topListLimit"]);
});

test("saving: only widgets the person may add, one copy where only one is allowed, checked sizes, settings and names", async () => {
  const { placementsToSave } = await import("../layout.ts");
  const saved = placementsToSave(
    registry,
    { ...owner, permissions: new Set() },
    [
      { id: "p1", widgetKey: "home.shortcuts", size: "wide", widgetSettings: {} },
      { id: null, widgetKey: "home.shortcuts", size: "normal" },
      { id: null, widgetKey: "quotes.earnings", size: "normal" }, // no permission
      { id: null, widgetKey: "gone.widget", size: "normal" },
      { id: "p2", widgetKey: "quotes.topClients", size: "normal", customTitle: "  My best clients  ", widgetSettings: { topListLimit: 10, extra: 1 } },
      { id: null, widgetKey: "quotes.topClients", size: "normal", customTitle: "Top clients", widgetSettings: { topListLimit: 4 } },
    ],
    new Map(),
  );
  assert.deepEqual(saved, [
    { id: "p1", widgetKey: "home.shortcuts", customTitle: null, size: "normal", widgetSettings: {} },
    { id: "p2", widgetKey: "quotes.topClients", customTitle: "My best clients", size: "normal", widgetSettings: { topListLimit: 10 } },
    // Named the same as the widget: no name of its own. 4 isn't a choice: back to 3.
    { id: null, widgetKey: "quotes.topClients", customTitle: null, size: "normal", widgetSettings: { topListLimit: 3 } },
  ]);
  const switchedOff = placementsToSave(registry, owner, [{ id: null, widgetKey: "home.shortcuts", size: "normal" }], new Map([["home.shortcuts", { isEnabled: false, companyWidgetSettings: {} }]]));
  assert.deepEqual(switchedOff, []);
  const longName = placementsToSave(registry, owner, [{ id: null, widgetKey: "quotes.topClients", size: "normal", customTitle: "x".repeat(100) }], new Map());
  assert.equal(longName[0]!.customTitle!.length, 60);
});

test("Settings › Widgets: every widget with the business's switch and checked settings", async () => {
  const { widgetSwitches } = await import("../layout.ts");
  const switches = widgetSwitches(
    registry,
    { enabledBlocks: new Set(["home"]) },
    new Map([
      ["home.shortcuts", { isEnabled: false, companyWidgetSettings: {} }],
      ["quotes.earnings", { isEnabled: true, companyWidgetSettings: { weeklyEarningsGoal: 600000, junk: 1 } }],
    ]),
  );
  assert.deepEqual(
    switches.map((item) => [item.widgetKey, item.blockIsOn, item.isEnabled]),
    [
      ["home.needsAttention", true, true],
      ["home.shortcuts", true, false],
      ["quotes.earnings", false, true],
      ["quotes.topClients", false, true],
    ],
  );
  const earnings = switches.find((item) => item.widgetKey === "quotes.earnings")!;
  assert.deepEqual(earnings.companySettingValues, { weeklyEarningsGoal: 600000 });
  assert.deepEqual(earnings.companySettings.map((setting) => setting.key), ["weeklyEarningsGoal"]);
});

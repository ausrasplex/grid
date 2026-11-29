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

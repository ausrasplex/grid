// Each person's Home in each business (docs/home-widgets.md): their own
// layout if they've made one, else the business's default, else Grid's
// built-in Home. Edit mode saves their own layout and resets it.
import { app, canSeeWidget, cleanWidgetSettings, notFound, type RequestContext } from "@grid/core";
import { audit, db } from "@grid/db";
import { placementsToSave, widgetChoices, widgetSwitches, widgetsToDraw, type CompanyWidgetChoices, type HomeWidgetToDraw, type PlacementToSave, type SavedPlacement, type WidgetChoice, type WidgetSwitch } from "./layout";
import type { HomeLayoutInput, WidgetSwitchInput } from "./validation";

export type HomeLayoutSource = "mine" | "business" | "builtIn";

export interface HomeLayout {
  source: HomeLayoutSource;
  widgets: HomeWidgetToDraw[];
}

async function companyChoices(companyId: string): Promise<CompanyWidgetChoices> {
  const rows = await db.companyHomeWidgetSetting.findMany({ where: { companyId } });
  return new Map(rows.map((row) => [row.widgetKey, { isEnabled: row.isEnabled, companyWidgetSettings: row.companyWidgetSettings }]));
}

/** The widgets to draw on Home for this person in this business, in order. */
export async function homeLayout(ctx: RequestContext): Promise<HomeLayout> {
  const { registry } = app();
  if (!ctx.companyId) return { source: "builtIn", widgets: [] };
  const [mine, businessDefault, choices] = await Promise.all([
    db.homeWidgetPlacement.findMany({ where: { userId: ctx.userId, companyId: ctx.companyId }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] }),
    db.companyHomeDefaultPlacement.findMany({ where: { companyId: ctx.companyId }, orderBy: { position: "asc" } }),
    companyChoices(ctx.companyId),
  ]);
  let source: HomeLayoutSource = "builtIn";
  let placements: SavedPlacement[];
  if (mine.length) {
    source = "mine";
    placements = mine;
  } else if (businessDefault.length) {
    source = "business";
    placements = businessDefault;
  } else {
    placements = registry.builtInHomeLayout(ctx).map((placement) => ({ id: null, widgetKey: placement.widgetKey, size: placement.size, widgetSettings: placement.settings }));
  }
  return { source, widgets: widgetsToDraw(registry, ctx, placements, choices) };
}

/** What the Add sheet offers this person (docs/home-widgets.md, "Add"). */
export async function homeWidgetChoices(ctx: RequestContext): Promise<WidgetChoice[]> {
  if (!ctx.companyId) return [];
  return widgetChoices(app().registry, ctx, await companyChoices(ctx.companyId));
}

/**
 * Saves edit mode's Done: the person's own Home in this business, in the
 * order sent. Widgets they can't see right now (Block off, switched off by
 * the Owner, no permission) aren't in what edit mode sends, so their rows
 * are kept as they were and come back to the same spot.
 */
export async function saveHomeLayout(ctx: RequestContext, input: HomeLayoutInput): Promise<HomeLayout> {
  const { registry } = app();
  const companyId = ctx.companyId!;
  const choices = await companyChoices(companyId);
  const toSave = placementsToSave(registry, ctx, input.placements, choices);
  await db.$transaction(async (tx) => {
    const existing = await tx.homeWidgetPlacement.findMany({ where: { userId: ctx.userId, companyId }, select: { id: true, widgetKey: true } });
    const unseen = existing.filter((row) => {
      const widget = registry.homeWidget(row.widgetKey);
      return widget && (!canSeeWidget(widget, ctx) || choices.get(widget.id)?.isEnabled === false);
    });
    const unseenIds = new Set(unseen.map((row) => row.id));
    const ownIds = new Set(existing.map((row) => row.id));
    await tx.homeWidgetPlacement.deleteMany({ where: { userId: ctx.userId, companyId, id: { notIn: [...unseenIds] } } });
    // Positions go up in tens; rows kept unseen keep theirs, so they land near where they were.
    await tx.homeWidgetPlacement.createMany({
      data: toSave.map((placement, index) => ({
        // Keep a copy's id when it was already theirs (only ids from their own Home, never another person's).
        ...(placement.id && ownIds.has(placement.id) && !unseenIds.has(placement.id) ? { id: placement.id } : {}),
        userId: ctx.userId,
        companyId,
        widgetKey: placement.widgetKey,
        customTitle: placement.customTitle,
        position: (index + 1) * 10,
        size: placement.size,
        widgetSettings: placement.widgetSettings,
      })),
    });
    await audit(tx, {
      blockId: "home",
      actorId: ctx.userId,
      companyId,
      entityType: "HomeLayout",
      entityId: ctx.userId,
      action: existing.length ? "updated" : "created",
      diff: { widgets: toSave.map((placement) => placement.widgetKey) },
    });
  });
  return homeLayout(ctx);
}

/** Reset to default: drops the person's own Home, so they get the business's default (else Grid's built-in one). */
export async function resetHomeLayout(ctx: RequestContext): Promise<HomeLayout> {
  const companyId = ctx.companyId!;
  await db.$transaction(async (tx) => {
    const removed = await tx.homeWidgetPlacement.deleteMany({ where: { userId: ctx.userId, companyId } });
    if (removed.count) await audit(tx, { blockId: "home", actorId: ctx.userId, companyId, entityType: "HomeLayout", entityId: ctx.userId, action: "reset" });
  });
  return homeLayout(ctx);
}

// ── Settings › Widgets (Owners and Admins: home.widgets.manage) ──

/** The business's default Home as the Owner would see it: its own rows, else Grid's built-in Home. */
export async function businessDefaultLayout(ctx: RequestContext): Promise<HomeLayout> {
  const { registry } = app();
  const companyId = ctx.companyId!;
  const [rows, choices] = await Promise.all([
    db.companyHomeDefaultPlacement.findMany({ where: { companyId }, orderBy: { position: "asc" } }),
    companyChoices(companyId),
  ]);
  if (rows.length) return { source: "business", widgets: widgetsToDraw(registry, ctx, rows, choices) };
  const builtIn = registry.builtInHomeLayout(ctx).map((placement) => ({ id: null, widgetKey: placement.widgetKey, size: placement.size, widgetSettings: placement.settings }));
  return { source: "builtIn", widgets: widgetsToDraw(registry, ctx, builtIn, choices) };
}

/**
 * Saves the business's default Home from edit mode. What the Owner can't
 * see right now (a Block that's off, a widget switched off) keeps its row,
 * the same as saving their own Home.
 */
export async function saveBusinessDefault(ctx: RequestContext, input: HomeLayoutInput): Promise<HomeLayout> {
  const { registry } = app();
  const companyId = ctx.companyId!;
  const choices = await companyChoices(companyId);
  const toSave: PlacementToSave[] = placementsToSave(registry, ctx, input.placements, choices);
  await db.$transaction(async (tx) => {
    const existing = await tx.companyHomeDefaultPlacement.findMany({ where: { companyId }, select: { id: true, widgetKey: true } });
    const unseenIds = new Set(
      existing
        .filter((row) => {
          const widget = registry.homeWidget(row.widgetKey);
          return widget && (!canSeeWidget(widget, ctx) || choices.get(widget.id)?.isEnabled === false);
        })
        .map((row) => row.id),
    );
    const ownIds = new Set(existing.map((row) => row.id));
    await tx.companyHomeDefaultPlacement.deleteMany({ where: { companyId, id: { notIn: [...unseenIds] } } });
    await tx.companyHomeDefaultPlacement.createMany({
      data: toSave.map((placement, index) => ({
        ...(placement.id && ownIds.has(placement.id) && !unseenIds.has(placement.id) ? { id: placement.id } : {}),
        companyId,
        widgetKey: placement.widgetKey,
        customTitle: placement.customTitle,
        position: (index + 1) * 10,
        size: placement.size,
        widgetSettings: placement.widgetSettings,
        updatedByUserId: ctx.userId,
      })),
    });
    await audit(tx, {
      blockId: "home",
      actorId: ctx.userId,
      companyId,
      entityType: "HomeDefault",
      entityId: companyId,
      action: existing.length ? "updated" : "created",
      diff: { widgets: toSave.map((placement) => placement.widgetKey) },
    });
  });
  return businessDefaultLayout(ctx);
}

/** Back to Grid's built-in Home as the business default. Members' own Homes aren't touched. */
export async function resetBusinessDefault(ctx: RequestContext): Promise<HomeLayout> {
  const companyId = ctx.companyId!;
  await db.$transaction(async (tx) => {
    const removed = await tx.companyHomeDefaultPlacement.deleteMany({ where: { companyId } });
    if (removed.count) await audit(tx, { blockId: "home", actorId: ctx.userId, companyId, entityType: "HomeDefault", entityId: companyId, action: "reset" });
  });
  return businessDefaultLayout(ctx);
}

/** Every widget with the business's switch and settings (Settings › Widgets). */
export async function listWidgetSwitches(ctx: RequestContext): Promise<WidgetSwitch[]> {
  return widgetSwitches(app().registry, ctx, await companyChoices(ctx.companyId!));
}

/** Switches a widget on or off for everyone in the business, and/or saves its business-wide settings. */
export async function saveWidgetSwitch(ctx: RequestContext, widgetKey: string, input: WidgetSwitchInput): Promise<WidgetSwitch> {
  const { registry } = app();
  const companyId = ctx.companyId!;
  const widget = registry.homeWidget(widgetKey);
  if (!widget) throw notFound("No such widget");
  await db.$transaction(async (tx) => {
    const existing = await tx.companyHomeWidgetSetting.findUnique({ where: { companyId_widgetKey: { companyId, widgetKey } } });
    const isEnabled = input.isEnabled ?? existing?.isEnabled ?? true;
    const companyWidgetSettings = input.companyWidgetSettings !== undefined
      ? cleanWidgetSettings(widget.companySettings, input.companyWidgetSettings)
      : cleanWidgetSettings(widget.companySettings, existing?.companyWidgetSettings);
    await tx.companyHomeWidgetSetting.upsert({
      where: { companyId_widgetKey: { companyId, widgetKey } },
      create: { companyId, widgetKey, isEnabled, companyWidgetSettings, updatedByUserId: ctx.userId },
      update: { isEnabled, companyWidgetSettings, updatedByUserId: ctx.userId },
    });
    await audit(tx, {
      blockId: "home",
      actorId: ctx.userId,
      companyId,
      entityType: "HomeWidgetSetting",
      entityId: widgetKey,
      action: input.isEnabled === undefined ? "updated" : isEnabled ? "turned_on" : "turned_off",
      diff: { widget: widget.name, isEnabled, companyWidgetSettings },
    });
  });
  const updated = (await listWidgetSwitches(ctx)).find((item) => item.widgetKey === widgetKey);
  return updated!;
}

/** A deleted business is gone for good: remove its Home layouts and widget choices. */
export async function purgeCompanyHome(companyId: string): Promise<void> {
  await db.$transaction([
    db.homeWidgetPlacement.deleteMany({ where: { companyId } }),
    db.companyHomeDefaultPlacement.deleteMany({ where: { companyId } }),
    db.companyHomeWidgetSetting.deleteMany({ where: { companyId } }),
  ]);
}

// Each person's Home in each business (docs/home-widgets.md): their own
// layout if they've made one, else the business's default, else Grid's
// built-in Home. Edit mode saves their own layout and resets it.
import { app, canSeeWidget, type RequestContext } from "@grid/core";
import { audit, db } from "@grid/db";
import { placementsToSave, widgetChoices, widgetsToDraw, type CompanyWidgetChoices, type HomeWidgetToDraw, type SavedPlacement, type WidgetChoice } from "./layout";
import type { HomeLayoutInput } from "./validation";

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
      action: existing.length ? "update" : "create",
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

/** A deleted business is gone for good: remove its Home layouts and widget choices. */
export async function purgeCompanyHome(companyId: string): Promise<void> {
  await db.$transaction([
    db.homeWidgetPlacement.deleteMany({ where: { companyId } }),
    db.companyHomeDefaultPlacement.deleteMany({ where: { companyId } }),
    db.companyHomeWidgetSetting.deleteMany({ where: { companyId } }),
  ]);
}

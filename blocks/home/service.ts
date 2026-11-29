// Each person's Home in each business (docs/home-widgets.md): their own
// layout if they've made one, else the business's default, else Grid's
// built-in Home. Saving and resetting come with edit mode.
import { app, type RequestContext } from "@grid/core";
import { db } from "@grid/db";
import { widgetsToDraw, type CompanyWidgetChoices, type HomeWidgetToDraw, type SavedPlacement } from "./layout";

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

/** A deleted business is gone for good: remove its Home layouts and widget choices. */
export async function purgeCompanyHome(companyId: string): Promise<void> {
  await db.$transaction([
    db.homeWidgetPlacement.deleteMany({ where: { companyId } }),
    db.companyHomeDefaultPlacement.deleteMany({ where: { companyId } }),
    db.companyHomeWidgetSetting.deleteMany({ where: { companyId } }),
  ]);
}

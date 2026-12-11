// Kits pages and the panel it puts on quotes (docs/kits-block.md).
//   /kits            Settings › Kits: the list, and how Kits show on PDFs
//   /kits/new        make a Kit (or start one from a quote)
//   /kits/<id>       one Kit
//   panel "quote.add"  "Kit" in a draft quote's Add sheet

import { can, hasStandardsLibrary } from "@grid/core";
import type { BlockPages, BlockPanels } from "@grid/ui";
import { getTaxSettings } from "@grid/block-quotes";
import { getKit, getSettings, listKits } from "../service";
import { AddKit } from "./AddKit";
import { KitEditor, type KitJson } from "./KitEditor";
import { KitsList, type KitRowJson } from "./KitsList";

/** Dates → strings, the way they reach a client component anyway. */
const json = <T,>(value: unknown): T => JSON.parse(JSON.stringify(value)) as T;

export const pages: BlockPages = {
  "": async ({ ctx, params: [id] }) => {
    if (!can(ctx, "kits.view")) return <p>You can&apos;t see Kits in this business.</p>;
    const [settings, tax] = await Promise.all([getSettings(ctx), getTaxSettings(ctx)]);
    const money = { currency: tax.currency, locale: tax.locale, taxName: tax.taxName };
    const canSeeCosts = can(ctx, "quotes.costs.view");
    if (id) {
      const isNew = id === "new";
      if (isNew && !can(ctx, "kits.manage")) return <p>You can&apos;t make Kits.</p>;
      const [kit, all] = await Promise.all([isNew ? null : getKit(ctx, id), listKits(ctx)]);
      const categories = [...new Set(all.map((row) => row.category).filter((name): name is string => !!name))].sort();
      return (
        <KitEditor
          key={kit?.id ?? "new"}
          initial={kit && json<KitJson>(kit)}
          categories={categories}
          canManage={can(ctx, "kits.manage")}
          canSeeCosts={canSeeCosts}
          marginTargetPct={settings.marginTargetPct}
          displayLocked={settings.display === "ALWAYS_LINE"}
          standardsOn={hasStandardsLibrary(ctx)}
          {...money}
        />
      );
    }
    return <KitsList initial={json<KitRowJson[]>(await listKits(ctx))} settings={settings} canManage={can(ctx, "kits.manage")} canSeeCosts={canSeeCosts} {...money} />;
  },
};

export const panels: BlockPanels = {
  // "Kit" in a draft quote's Add sheet (the quote editor only asks for draft quotes the person can change).
  "quote.add": async ({ ctx }) => {
    if (!can(ctx, "kits.view")) return null;
    const [settings, tax] = await Promise.all([getSettings(ctx), getTaxSettings(ctx)]);
    return <AddKit currency={tax.currency} locale={tax.locale} taxName={tax.taxName} displayLocked={settings.display === "ALWAYS_LINE"} />;
  },
};

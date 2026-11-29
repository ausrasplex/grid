// Xero's page (docs/invoices-block.md §4).
//   /xero/settings   Settings › Xero

import { can, notFound } from "@grid/core";
import type { BlockPages } from "@grid/ui";
import { getSettings } from "../service";
import { XeroSettings, type XeroSettingsJson } from "./XeroSettings";

const json = <T,>(value: unknown): T => JSON.parse(JSON.stringify(value)) as T;

export const pages: BlockPages = {
  settings: async ({ ctx }) => {
    if (!can(ctx, "xero.manage")) return <p>Only the Owner can set up Xero.</p>;
    return <XeroSettings initial={json<XeroSettingsJson>(await getSettings(ctx))} />;
  },
  "": async () => {
    throw notFound("Page not found");
  },
};

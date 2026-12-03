import { defineBlock } from "@grid/core";

// Worker Assets (docs/worker-assets-block.md): a worker's own tools and
// gear, kept apart from the business's Company Assets (the assets Block).
// Each person's own, like the Wallet: tied to the person, not a business,
// so it stays with them when they change or leave one, and no business can
// see it. Laid out like Docket's Fixtures, with a QR tag on each. No faults:
// the owner already knows what's wrong with their own gear.
// Core, so it's there whichever business you're working in.
export default defineBlock({
  id: "workerassets",
  // Pages at /my-assets.
  address: "my-assets",
  name: "My Assets",
  version: "1.0.0",
  description: "Your own tools and gear, with QR tags, parts, manuals, test & tag reminders and price tracking. Yours, not the business's. Part of the core.",
  required: true,
  dependsOn: ["users", "templates"],
  menus: [{ id: "workerassets.mine", keywords: ["tools", "test and tag", "QR", "my tools"], slot: "settings.user", label: "My Assets", icon: "wrench", href: "/my-assets", order: 25 }],
  routes: async () => (await import("./routes")).routes,
  fileAccess: async () => (await import("./service")).canReadMyFile,
  cleanup: async () => ({ purgeDeleted: (await import("./service")).purgeDeleted }),
  jobs: async () => ({
    // Every 30 minutes: the shop pages that are due (weekly each), a few at a time.
    "workerassets.prices": { handler: async () => void (await (await import("./prices")).runDueChecks()), schedule: "*/30 * * * *" },
  }),
  // A scanned tag (/go/<code>) opens the tool for its owner. Anyone else
  // gets the public "This belongs to…" page (publicRouteTargets, and the
  // tool's page sends signed-in people who aren't the owner there too).
  routeTargets: {
    WorkerAsset: (id) => `/my-assets/${id}`,
  },
  publicRouteTargets: {
    WorkerAsset: (_id, code) => `/p/workerassets/tag/${code}`,
  },
});

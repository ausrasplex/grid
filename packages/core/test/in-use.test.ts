// What still uses something an Owner wants to delete (in-use.ts,
// docs/recently-deleted.md "Only when nothing uses it").
import { test } from "node:test";
import assert from "node:assert/strict";
import { BlockRegistry, PUT_BACK_PERMISSION, configureApp, defineBlock, freeToRemove, isHttpError, refuseWhileUsed, requirePutBack, usageWords, whatUses, type AppServices, type InUseQuery, type RequestContext } from "../src/index.ts";

const asked: InUseQuery[] = [];

// Jobs at a client, counting deleted ones only when asked.
const projects = defineBlock({
  id: "projects",
  name: "Jobs",
  version: "1.0.0",
  inUse: async () => async (query) => {
    asked.push(query);
    if (query.entityType !== "Client") return [];
    return [{ count: query.includeDeleted ? 3 : 2, one: "job", many: "jobs" }];
  },
});
// Quotes: one live, plus one in Recently deleted.
const quotes = defineBlock({
  id: "quotes",
  name: "Quotes",
  version: "1.0.0",
  inUse: async () => async (query) => (query.entityType === "Client" ? [{ count: query.includeDeleted ? 2 : 1, one: "quote", many: "quotes" }] : []),
});
// Invoices: none, so its line is left out.
const invoices = defineBlock({
  id: "invoices",
  name: "Invoices",
  version: "1.0.0",
  inUse: async () => async () => [{ count: 0, one: "invoice", many: "invoices" }],
});
// Only deleted things point at the site.
const sites = defineBlock({
  id: "sites",
  name: "Sites",
  version: "1.0.0",
  inUse: async () => async (query) => (query.entityType === "Site" && query.includeDeleted ? [{ count: 1, one: "job", many: "jobs" }] : []),
});

configureApp({ registry: new BlockRegistry([projects, quotes, invoices, sites]) } as unknown as AppServices);

const client = { companyId: "company-1", entityType: "Client" as const, entityId: "client-1" };

test("whatUses asks every Block and leaves out empty lines", async () => {
  const lines = await whatUses({ ...client, includeDeleted: false });
  assert.deepEqual(
    lines.map((line) => [line.blockId, line.count]),
    [
      ["projects", 2],
      ["quotes", 1],
    ],
  );
  assert.equal(asked.at(-1)?.includeDeleted, false);
});

test("whatUses can leave a Block out", async () => {
  const lines = await whatUses({ ...client, includeDeleted: false }, { skipBlocks: ["projects"] });
  assert.deepEqual(lines.map((line) => line.blockId), ["quotes"]);
});

test("usageWords reads like a sentence", () => {
  assert.equal(usageWords([]), "");
  assert.equal(usageWords([{ count: 1, one: "job", many: "jobs" }]), "1 job");
  assert.equal(
    usageWords([
      { count: 2, one: "job", many: "jobs" },
      { count: 0, one: "invoice", many: "invoices" },
      { count: 1, one: "quote", many: "quotes" },
      { count: 3, one: "photo", many: "photos" },
    ]),
    "2 jobs, 1 quote and 3 photos",
  );
});

test("refuseWhileUsed says what's still there", async () => {
  await assert.rejects(
    () => refuseWhileUsed(client, "Smith Electrical"),
    (error: unknown) => isHttpError(error) && error.status === 409 && error.message === "Smith Electrical still has 2 jobs and 1 quote. Delete those first, then try again.",
  );
  await refuseWhileUsed({ companyId: "company-1", entityType: "Site", entityId: "site-1" }, "12 Smith St");
});

test("freeToRemove waits while anything in Recently deleted still points at it", async () => {
  assert.equal(await freeToRemove(client), false);
  assert.equal(await freeToRemove({ companyId: "company-1", entityType: "Site", entityId: "site-1" }), false);
  assert.equal(await freeToRemove({ companyId: "company-1", entityType: "Asset", entityId: "asset-1" }), true);
});

test("Admins get every permission; Owners all but adminOnly ones (Put back)", () => {
  const companies = defineBlock({
    id: "companies",
    name: "Companies",
    version: "1.0.0",
    permissions: [
      { key: "companies.business.delete", label: "Delete the business" },
      { key: "companies.deleted.manage", label: "See Recently deleted and put things back", adminOnly: true },
    ],
  });
  const quotesWithDelete = defineBlock({
    id: "quotes",
    name: "Quotes",
    version: "1.0.0",
    permissions: [
      { key: "quotes.view", label: "See quotes" },
      { key: "quotes.delete", label: "Delete quotes" },
    ],
    grants: { FOREMAN: ["quotes.view"] },
  });
  const registry = new BlockRegistry([companies, quotesWithDelete]);
  assert.deepEqual(registry.grantsFor("ADMIN").sort(), ["companies.business.delete", "companies.deleted.manage", "quotes.delete", "quotes.view"]);
  assert.deepEqual(registry.grantsFor("OWNER").sort(), ["companies.business.delete", "quotes.delete", "quotes.view"]);
  assert.deepEqual(registry.grantsFor("FOREMAN"), ["quotes.view"]);
});

test("Put back needs the Admin permission", () => {
  const owner = { permissions: new Set(["quotes.delete"]) } as unknown as RequestContext;
  const admin = { permissions: new Set(["quotes.delete", PUT_BACK_PERMISSION]) } as unknown as RequestContext;
  assert.throws(() => requirePutBack(owner), (error: unknown) => isHttpError(error) && error.status === 403);
  requirePutBack(admin);
});

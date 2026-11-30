// The Activity log (Settings › Activity): who changed what in the business,
// when, and from which device and IP address. Read from the audit log every
// Block writes to (`audit()` in @grid/db). Your own account changes (like
// your email) show too, since they belong to no business.

import { app, requireCompany, type RequestContext } from "@grid/core";
import { db, type Prisma } from "@grid/db";
import { capital, clientOf, plainWordMatches, searchWords, summaryOf, whatOf } from "./activity-words";

export interface ActivityRow {
  id: string;
  at: Date;
  /** Who did it ("Jesse Morelli"), or null for Grid itself (background work). */
  who: string | null;
  whoId: string | null;
  /** "Deleted a site note", "Job: covers changed". */
  summary: string;
  /** The thing's name, when the change says it ("Lockbox", "Q-1004"). */
  what: string | null;
  /** Which part of Grid made it ("Sites", "Photos"). */
  part: string;
  details: unknown;
  ip: string | null;
  userAgent: string | null;
}

const PAGE = 50;

/** A search word for LIKE: its own % and _ matched as themselves. */
const likePattern = (word: string) => `%${word.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;

/**
 * The ids of a page of the business's activity matching the search, newest
 * first. Each word has to match something: the details recorded (names,
 * email addresses, numbers), the plain words the log shows ("photo",
 * "returned"), the part of Grid, the person, or the IP address.
 */
async function searchIds(ctx: RequestContext, companyId: string, words: string[], options: { before?: { createdAt: Date; id: string }; person?: string }): Promise<string[]> {
  const values: unknown[] = [];
  const value = (item: unknown) => (values.push(item), `$${values.length}`);
  const conditions = [`("companyId" = ${value(companyId)} OR ("companyId" IS NULL AND "actorId" = ${value(ctx.userId)}))`];
  if (options.person) conditions.push(`"actorId" = ${value(options.person)}`);
  if (options.before) {
    const at = value(options.before.createdAt);
    conditions.push(`("createdAt" < ${at} OR ("createdAt" = ${at} AND id < ${value(options.before.id)}))`);
  }
  const blocks = app().registry.blocks;
  const members = await db.membership.findMany({ where: { companyId }, select: { user: { select: { id: true, name: true } } } });
  for (const word of words) {
    const pattern = value(likePattern(word));
    const plain = plainWordMatches(word);
    const blockIds = blocks.filter((block) => block.name.toLowerCase().includes(word) || block.id.includes(word)).map((block) => block.id);
    const actorIds = members.filter((member) => member.user.name.toLowerCase().includes(word)).map((member) => member.user.id);
    conditions.push(
      "(" +
        [
          `diff::text ILIKE ${pattern}`,
          `regexp_replace("entityType", '([a-z])([A-Z])', '\\1 \\2', 'g') ILIKE ${pattern}`,
          `replace(action, '_', ' ') ILIKE ${pattern}`,
          `ip ILIKE ${pattern}`,
          `"entityType" = ANY(${value(plain.entityTypes)}::text[])`,
          `action = ANY(${value(plain.actions)}::text[])`,
          `"blockId" = ANY(${value(blockIds)}::text[])`,
          `"actorId" = ANY(${value(actorIds)}::text[])`,
        ].join(" OR ") +
        ")",
    );
  }
  const found = await db.$queryRawUnsafe<{ id: string }[]>(
    `SELECT id FROM "AuditLog" WHERE ${conditions.join(" AND ")} ORDER BY "createdAt" DESC, id DESC LIMIT ${PAGE + 1}`,
    ...values,
  );
  return found.map((row) => row.id);
}

/**
 * A page of the business's activity, newest first. `before` is the last
 * row's id from the previous page; `person` narrows it to one person;
 * `search` to rows matching every word typed.
 */
export async function listActivity(ctx: RequestContext, options: { before?: string; person?: string; search?: string } = {}): Promise<{ rows: ActivityRow[]; more: boolean }> {
  const companyId = requireCompany(ctx);
  const last = options.before ? await db.auditLog.findFirst({ where: { id: options.before }, select: { createdAt: true, id: true } }) : null;
  const words = searchWords(options.search ?? "");
  let found;
  if (words.length) {
    const ids = await searchIds(ctx, companyId, words, { before: last ?? undefined, person: options.person });
    const rows = await db.auditLog.findMany({ where: { id: { in: ids } } });
    const position = new Map(ids.map((id, index) => [id, index]));
    found = rows.sort((first, second) => position.get(first.id)! - position.get(second.id)!);
  } else {
    const where: Prisma.AuditLogWhereInput = {
      OR: [{ companyId }, { companyId: null, actorId: ctx.userId }],
      ...(options.person ? { actorId: options.person } : {}),
    };
    if (last) {
      where.AND = [{ OR: [{ createdAt: { lt: last.createdAt } }, { createdAt: last.createdAt, id: { lt: last.id } }] }];
    }
    found = await db.auditLog.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: PAGE + 1 });
  }
  const page = found.slice(0, PAGE);
  const people = await db.user.findMany({ where: { id: { in: [...new Set(page.map((row) => row.actorId).filter((id): id is string => !!id))] } }, select: { id: true, name: true } });
  const name = new Map(people.map((person) => [person.id, person.name]));
  const registry = app().registry;
  return {
    more: found.length > PAGE,
    rows: page.map((row) => ({
      id: row.id,
      at: row.createdAt,
      // Someone signed in, else a client (opening an email), else Grid itself.
      who: row.actorId ? (name.get(row.actorId) ?? "Someone") : clientOf(row.diff),
      whoId: row.actorId,
      summary: summaryOf(row.entityType, row.action),
      what: whatOf(row.diff),
      part: registry.get(row.blockId)?.name ?? capital(row.blockId),
      details: row.diff,
      ip: row.ip,
      userAgent: row.userAgent,
    })),
  };
}

/** The people who appear in the business's activity, for the "Who" filter. */
export async function activityPeople(ctx: RequestContext): Promise<{ id: string; name: string }[]> {
  const companyId = requireCompany(ctx);
  const members = await db.membership.findMany({ where: { companyId }, select: { user: { select: { id: true, name: true } } } });
  return members.map((member) => member.user).sort((first, second) => first.name.localeCompare(second.name));
}

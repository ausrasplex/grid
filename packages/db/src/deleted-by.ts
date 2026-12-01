// Who deleted what, for Settings › Recently deleted (docs/recently-deleted.md).

import { db } from "./client";

/** People's names by id, for "deleted by". Ids that are null or unknown are left out. */
export async function namesById(ids: (string | null | undefined)[]): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((id): id is string => !!id))];
  if (!wanted.length) return new Map();
  const people = await db.user.findMany({ where: { id: { in: wanted } }, select: { id: true, name: true } });
  return new Map(people.map((person) => [person.id, person.name]));
}

import type { Driver } from "./driver";
import { SCHEMA, T } from "./schema";

/**
 * Everything except Users, children before parents: what `npm run db:clear` empties
 * so the owner can start entering real groups while keeping their logins
 * (and the wrong-password counters, which aren't business data).
 */
export const BUSINESS_TABLES = [...SCHEMA].reverse().filter((t) => t.name !== T.users && t.name !== T.loginAttempts);

/** How many records each business table holds, in the order they would be cleared. */
export async function countBusinessData(db: Driver) {
  const counts: Record<string, number> = {};
  for (const table of BUSINESS_TABLES) {
    counts[table.name] = (await db.select(table.name, { fields: [table.fields[0]!.name] })).length;
  }
  return counts;
}

/** PERMANENTLY deletes every record in the business tables. Users are left untouched. */
export async function clearBusinessData(db: Driver, { log = () => {} }: { log?: (message: string) => void } = {}) {
  const counts: Record<string, number> = {};
  for (const table of BUSINESS_TABLES) {
    const rows = await db.select(table.name, { fields: [table.fields[0]!.name] });
    await db.destroy(table.name, rows.map((r) => r.id));
    counts[table.name] = rows.length;
    log(`- cleared ${table.name} (${rows.length})`);
  }
  return counts;
}

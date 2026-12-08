import { getDriver } from "./connection";
import type { Fields, StoredRecord } from "./driver";
import { num, str } from "./fields";
import { LoginAttemptF, T } from "./schema";

/**
 * Wrong-password counters, kept in the database so every server instance sees the
 * same numbers. Never cached. The rules that use them live in lib/auth/throttle.ts.
 */

/** Times are milliseconds since 1970; 0 means "not set". */
export interface AttemptEntry {
  failures: number;
  firstFailure: number;
  lockedUntil: number;
}

interface StoredAttempt extends AttemptEntry {
  id: string;
  key: string;
}

const time = (value: unknown) => {
  const ms = Date.parse(str(value as string));
  return Number.isNaN(ms) ? 0 : ms;
};

function toAttempt({ id, fields: f }: StoredRecord): StoredAttempt {
  return {
    id,
    key: str(f[LoginAttemptF.key]),
    failures: num(f[LoginAttemptF.failures]),
    firstFailure: time(f[LoginAttemptF.firstFailure]),
    lockedUntil: time(f[LoginAttemptF.lockedUntil]),
  };
}

function toFields(key: string, entry: AttemptEntry): Fields {
  return {
    [LoginAttemptF.key]: key,
    [LoginAttemptF.failures]: entry.failures,
    [LoginAttemptF.firstFailure]: new Date(entry.firstFailure).toISOString(),
    [LoginAttemptF.lockedUntil]: entry.lockedUntil ? new Date(entry.lockedUntil).toISOString() : null,
  };
}

async function rowsFor(keys: string[]) {
  if (keys.length === 0) return [];
  const db = await getDriver();
  return (await db.select(T.loginAttempts, { filter: { field: LoginAttemptF.key, in: keys } })).map(toAttempt);
}

/** Current counter per key. If a race ever made two rows for one key, the bigger one counts. */
export async function findAttempts(keys: string[]): Promise<Map<string, AttemptEntry>> {
  const out = new Map<string, StoredAttempt>();
  for (const row of await rowsFor(keys)) {
    const previous = out.get(row.key);
    if (!previous || row.failures > previous.failures || row.lockedUntil > previous.lockedUntil) out.set(row.key, row);
  }
  return out;
}

/**
 * Replace each key's counter with `next(current)`. An existing row is locked while it
 * changes, so wrong passwords sent at the same moment are all counted.
 */
export async function updateAttempts(changes: { key: string; next: (current: AttemptEntry | undefined) => AttemptEntry }[]) {
  const db = await getDriver();
  const existing = (await findAttempts(changes.map((c) => c.key))) as Map<string, StoredAttempt>;
  for (const { key, next } of changes) {
    const found = existing.get(key);
    if (!found) {
      await db.create(T.loginAttempts, [toFields(key, next(undefined))]);
      continue;
    }
    await db.transaction(async (tx) => {
      const row = await tx.findForUpdate(T.loginAttempts, found.id);
      const value = next(row ? toAttempt(row) : undefined);
      if (row) await tx.update(T.loginAttempts, [{ id: found.id, fields: toFields(key, value) }]);
      else await tx.create(T.loginAttempts, [toFields(key, value)]);
    });
  }
}

export async function deleteAttempts(keys: string[]) {
  const rows = await rowsFor(keys);
  if (rows.length === 0) return;
  const db = await getDriver();
  await db.destroy(T.loginAttempts, rows.map((r) => r.id));
}

/** Drop counters whose window and lock both ended before `before` (the daily cron calls this). */
export async function pruneAttempts(before: number) {
  const db = await getDriver();
  const stale = (await db.select(T.loginAttempts)).map(toAttempt).filter((r) => Math.max(r.firstFailure, r.lockedUntil) < before);
  if (stale.length) await db.destroy(T.loginAttempts, stale.map((r) => r.id));
  return stale.length;
}

/**
 * Short-lived in-process cache for read-heavy data.
 * Entries are tagged by table; every write invalidates its table's tag, so the
 * user who made a change always sees it. Other server instances catch up when
 * their entry expires (TTL), which keeps cross-device staleness to seconds.
 *
 * Reference tables get a short grace period after the TTL: the slightly old copy is
 * served at once while a fresh one loads in the background, so a tap never waits on
 * the database just because the cache happened to expire. Activity data (payments,
 * notifications) has no grace: it is always at most 30 seconds old.
 */
import { after } from "next/server";

/** Groups, customers, memberships, users, auctions: change rarely, read constantly. */
export const REFERENCE_TTL_MS = 120_000;
/** How long past the TTL a reference table may still be served while it refreshes. */
export const REFERENCE_GRACE_MS = 60_000;
/** Payments and notifications: change often. */
export const ACTIVITY_TTL_MS = 30_000;

/** Don't start another background refresh of the same entry within this time. */
const REFRESH_RETRY_MS = 10_000;

interface Entry {
  expires: number;
  /** Served (while refreshing) until this time. */
  staleUntil: number;
  tags: string[];
  value: Promise<unknown>;
  refreshStarted: number;
}

const g = globalThis as { __chitfundCache?: Map<string, Entry> };
const store = (g.__chitfundCache ??= new Map<string, Entry>());

/** Keep the work alive after the response is sent (serverless), when we are inside a request. */
function inBackground(work: Promise<unknown>) {
  try {
    after(() => work);
  } catch {
    // Not inside a request (scripts, tests): the promise simply runs on its own.
  }
}

function entryFor(tags: string[], ttlMs: number, value: Promise<unknown>): Entry {
  const now = Date.now();
  const grace = ttlMs >= REFERENCE_TTL_MS ? REFERENCE_GRACE_MS : 0;
  return { expires: now + ttlMs, staleUntil: now + ttlMs + grace, tags, value, refreshStarted: 0 };
}

export function cached<T>(key: string, tags: string[], ttlMs: number, load: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const hit = store.get(key);
  if (hit && hit.expires > now) return hit.value as Promise<T>;

  if (hit && hit.staleUntil > now) {
    if (now - hit.refreshStarted > REFRESH_RETRY_MS) {
      hit.refreshStarted = now;
      const refresh = load()
        .then((fresh) => {
          // Skip it if a write cleared or replaced the entry while we were loading.
          if (store.get(key) === hit) store.set(key, entryFor(tags, ttlMs, Promise.resolve(fresh)));
        })
        .catch(() => {});
      inBackground(refresh);
    }
    return hit.value as Promise<T>;
  }

  // Store the promise itself so concurrent callers share one database query.
  const value = load().catch((error) => {
    if (store.get(key)?.value === value) store.delete(key);
    throw error;
  });
  store.set(key, entryFor(tags, ttlMs, value));
  return value;
}

export function invalidate(...tags: string[]) {
  for (const [key, entry] of store) {
    if (entry.tags.some((t) => tags.includes(t))) store.delete(key);
  }
}

export function clearCache() {
  store.clear();
}

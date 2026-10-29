/**
 * Short-lived in-process cache for read-heavy Airtable data.
 * Entries are tagged by table; every write invalidates its table's tag, so the
 * user who made a change always sees it. Other server instances catch up when
 * their entry expires (TTL), which keeps cross-device staleness to seconds.
 */

/** Groups, customers, memberships, users, auctions: change rarely, read constantly. */
export const REFERENCE_TTL_MS = 120_000;
/** Payments and notifications: change often. */
export const ACTIVITY_TTL_MS = 30_000;

interface Entry {
  expires: number;
  tags: string[];
  value: Promise<unknown>;
}

const g = globalThis as { __chitfundCache?: Map<string, Entry> };
const store = (g.__chitfundCache ??= new Map<string, Entry>());

export function cached<T>(key: string, tags: string[], ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit && hit.expires > Date.now()) return hit.value as Promise<T>;

  // Store the promise itself so concurrent callers share one Airtable request.
  const value = load().catch((error) => {
    if (store.get(key)?.value === value) store.delete(key);
    throw error;
  });
  store.set(key, { expires: Date.now() + ttlMs, tags, value });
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

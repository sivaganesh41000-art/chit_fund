import { ACTIVITY_TTL_MS, cached, invalidate } from "./cache";
import { getDriver } from "./connection";
import type { Fields, StoredRecord } from "./driver";
import { bool, nowISO, optStr, str } from "./fields";
import { NotificationF, T } from "./schema";
import type { NotificationEntry, NotificationType } from "./types";

const TAG = "notifications";

function toEntry({ id, fields: f }: StoredRecord): NotificationEntry {
  return {
    id,
    subject: str(f[NotificationF.subject]),
    type: (str(f[NotificationF.type]) || "OwnerDigest") as NotificationType,
    groupId: optStr(f[NotificationF.groupId]),
    customerId: optStr(f[NotificationF.customerId]),
    recipient: optStr(f[NotificationF.recipient]),
    dedupeKey: str(f[NotificationF.dedupeKey]),
    sentAt: str(f[NotificationF.sentAt]),
    status: (str(f[NotificationF.status]) || "Sent") as NotificationEntry["status"],
    read: bool(f[NotificationF.read]),
    detail: optStr(f[NotificationF.detail]),
  };
}

export type NewNotification = Omit<NotificationEntry, "id" | "sentAt" | "read"> & { sentAt?: string; read?: boolean };

function toFields(entry: NewNotification): Fields {
  return {
    [NotificationF.subject]: entry.subject,
    [NotificationF.type]: entry.type,
    [NotificationF.groupId]: entry.groupId,
    [NotificationF.customerId]: entry.customerId,
    [NotificationF.recipient]: entry.recipient,
    [NotificationF.dedupeKey]: entry.dedupeKey,
    [NotificationF.sentAt]: entry.sentAt ?? nowISO(),
    [NotificationF.status]: entry.status,
    [NotificationF.read]: entry.read ?? false,
    [NotificationF.detail]: entry.detail ?? null,
  };
}

/** Newest first. The bell only ever needs recent entries, so cap the read. */
export function listNotifications({ limit = 100 }: { limit?: number } = {}): Promise<NotificationEntry[]> {
  return cached(`notifications:${limit}`, [TAG], ACTIVITY_TTL_MS, async () => {
    const db = await getDriver();
    const rows = await db.select(T.notifications, {
      fields: Object.values(NotificationF),
      sort: [{ field: NotificationF.sentAt, direction: "desc" }],
      maxRecords: limit,
    });
    return rows.map(toEntry);
  });
}

export function countUnreadNotifications(): Promise<number> {
  return cached("notifications:unread", [TAG], ACTIVITY_TTL_MS, async () => {
    const db = await getDriver();
    const rows = await db.select(T.notifications, {
      filter: { field: NotificationF.read, eq: false },
      fields: [NotificationF.read],
    });
    return rows.length;
  });
}

/**
 * Entries already logged under these keys, read fresh. Keys look like
 * "digest|2026-10-29|recGroup" — one per day, group and customer — which is how the
 * daily check avoids sending the same email twice.
 */
export async function findNotificationsByKeys(keys: string[]): Promise<Map<string, NotificationEntry>> {
  const db = await getDriver();
  const found = new Map<string, NotificationEntry>();
  // Small batches keep the Airtable formula (and URL) short.
  for (let i = 0; i < keys.length; i += 25) {
    const rows = await db.select(T.notifications, {
      filter: { field: NotificationF.dedupeKey, in: keys.slice(i, i + 25) },
      fields: Object.values(NotificationF),
    });
    for (const entry of rows.map(toEntry)) {
      // Prefer a "Sent" entry if a key was somehow logged twice.
      if (!found.has(entry.dedupeKey) || entry.status === "Sent") found.set(entry.dedupeKey, entry);
    }
  }
  return found;
}

export async function logNotification(entry: NewNotification): Promise<NotificationEntry> {
  return (await saveNotifications([{ entry }]))[0]!;
}

/** Create new log entries, or update the given ones (a retry after "Failed"/"Skipped"). */
export async function saveNotifications(items: { entry: NewNotification; existingId?: string }[]) {
  const db = await getDriver();
  const created = await db.create(
    T.notifications,
    items.filter((i) => !i.existingId).map((i) => toFields(i.entry)),
  );
  const updated = await db.update(
    T.notifications,
    items.filter((i) => i.existingId).map((i) => ({ id: i.existingId!, fields: toFields(i.entry) })),
  );
  if (items.length) invalidate(TAG);
  return [...created, ...updated].map(toEntry);
}

export async function markAllNotificationsRead() {
  const db = await getDriver();
  const unread = await db.select(T.notifications, {
    filter: { field: NotificationF.read, eq: false },
    fields: [NotificationF.read],
  });
  if (unread.length === 0) return 0;
  await db.update(T.notifications, unread.map((r) => ({ id: r.id, fields: { [NotificationF.read]: true } })));
  invalidate(TAG);
  return unread.length;
}

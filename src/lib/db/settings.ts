import { DEFAULT_REMINDERS } from "@/lib/rules";
import { notificationSettingsSchema, type NotificationSettings } from "@/lib/validation";
import { cached, invalidate, REFERENCE_TTL_MS } from "./cache";
import { getDriver } from "./connection";
import { DomainError, parseInput } from "./errors";
import { nowISO, str } from "./fields";
import { SettingF, T } from "./schema";

const TAG = "settings";
const NOTIFICATIONS_KEY = "notifications";

/** Airtable answers 403/404 for a table that doesn't exist yet (db:setup not re-run). */
function isMissingTable(error: unknown) {
  const status = (error as { statusCode?: number } | null)?.statusCode;
  return status === 403 || status === 404;
}

async function findRow(key: string) {
  const db = await getDriver();
  const [row] = await db.select(T.settings, {
    filter: { field: SettingF.key, eq: key },
    fields: [SettingF.key, SettingF.value],
    maxRecords: 1,
  });
  return row;
}

/** The customer reminder schedule; defaults until the owner saves their own. */
export function getNotificationSettings(): Promise<NotificationSettings> {
  return cached("settings:notifications", [TAG], REFERENCE_TTL_MS, async () => {
    try {
      const row = await findRow(NOTIFICATIONS_KEY);
      if (!row) return { ...DEFAULT_REMINDERS };
      const saved = JSON.parse(str(row.fields[SettingF.value]) || "{}") as object;
      const parsed = notificationSettingsSchema.safeParse({ ...DEFAULT_REMINDERS, ...saved });
      return parsed.success ? parsed.data : { ...DEFAULT_REMINDERS };
    } catch (error) {
      if (error instanceof SyntaxError || isMissingTable(error)) return { ...DEFAULT_REMINDERS };
      throw error;
    }
  });
}

export async function saveNotificationSettings(input: NotificationSettings): Promise<NotificationSettings> {
  const data = parseInput(notificationSettingsSchema, input);
  const db = await getDriver();
  const fields = { [SettingF.key]: NOTIFICATIONS_KEY, [SettingF.value]: JSON.stringify(data), [SettingF.updatedAt]: nowISO() };
  try {
    const row = await findRow(NOTIFICATIONS_KEY);
    if (row) await db.update(T.settings, [{ id: row.id, fields }]);
    else await db.create(T.settings, [fields]);
  } catch (error) {
    if (isMissingTable(error)) {
      throw new DomainError("NOT_FOUND", "The Settings table is missing. Run `npm run db:setup` once, then try again.");
    }
    throw error;
  }
  invalidate(TAG);
  return data;
}

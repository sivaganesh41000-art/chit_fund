import type { Driver, StoredRecord } from "./driver";
import { SCHEMA } from "./schema";

export interface Backup {
  app: "chitfund";
  version: 1;
  createdAt: string;
  /** Every record of every table, with all its fields, keyed by table name. */
  tables: Record<string, StoredRecord[]>;
  /** Tables the base doesn't have yet (db:setup not re-run); nothing to back up there. */
  missing: string[];
}

/** Airtable answers 403/404 for a table that doesn't exist yet. */
function isMissingTable(error: unknown) {
  const status = (error as { statusCode?: number } | null)?.statusCode;
  return status === 403 || status === 404;
}

/** Reads the whole base, every table and field (Users include password hashes, so keep the file private). */
export async function backupDatabase(db: Driver, now = new Date()): Promise<Backup> {
  const tables: Record<string, StoredRecord[]> = {};
  const missing: string[] = [];
  for (const table of SCHEMA) {
    try {
      tables[table.name] = await db.select(table.name);
    } catch (error) {
      if (!isMissingTable(error)) throw error;
      missing.push(table.name);
    }
  }
  return { app: "chitfund", version: 1, createdAt: now.toISOString(), tables, missing };
}

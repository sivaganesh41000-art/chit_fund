/**
 * Saves every record in the database to backups/chitfund-YYYY-MM-DD-HHMM.json.
 * Only reads, never changes anything. Run it every month and keep the files somewhere safe.
 *
 *   npm run db:backup
 *
 * The file includes users' password hashes: don't share it or upload it anywhere public.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { backupDatabase } from "@/lib/db/backup";
import { closeDriver, databaseMode, getDriver } from "@/lib/db/connection";

loadEnvConfig(process.cwd());

async function main() {
  if (databaseMode() !== "postgres") {
    console.error("✗ Set DATABASE_URL in .env.local first.");
    process.exit(1);
  }
  const backup = await backupDatabase(await getDriver());

  // Local time in the name, so it matches the clock on this computer.
  const d = new Date(backup.createdAt);
  const two = (n: number) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}`;
  const dir = path.join(process.cwd(), "backups");
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `chitfund-${stamp}.json`);
  writeFileSync(file, JSON.stringify(backup, null, 2));

  console.table(Object.fromEntries(Object.entries(backup.tables).map(([name, rows]) => [name, rows.length])));
  if (backup.missing.length) console.log(`(Not in this database yet, run db:setup; skipped: ${backup.missing.join(", ")})`);
  console.log(`✓ Saved ${file}`);
  console.log("  Keep it private: it includes users' password hashes.");
}

main()
  .catch((error) => {
    console.error("✗", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(closeDriver);

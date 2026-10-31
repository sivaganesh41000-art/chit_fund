/**
 * Empties the database so you can start on real data: groups, customers, members,
 * payments, auctions, notifications and settings. Users (your logins) are kept.
 *
 *   npm run db:clear             # only shows what would be deleted
 *   npm run db:clear -- --yes    # PERMANENTLY deletes those records
 */
import { loadEnvConfig } from "@next/env";
import { clearBusinessData, countBusinessData } from "@/lib/db/clear";
import { closeDriver, databaseMode, getDriver } from "@/lib/db/connection";

loadEnvConfig(process.cwd());

async function main() {
  if (databaseMode() !== "postgres") {
    console.error("✗ Set DATABASE_URL in .env.local first.");
    process.exit(1);
  }
  const db = await getDriver();

  if (!process.argv.includes("--yes")) {
    console.table(await countBusinessData(db));
    console.log("Nothing was deleted. These records would be PERMANENTLY deleted; Users are kept.");
    console.log("To go ahead, run: npm run db:clear -- --yes");
    return;
  }

  console.table(await clearBusinessData(db, { log: (m) => console.log(m) }));
  console.log("✓ Cleared. Restart the app (npm run dev) so it stops showing cached data.");
}

main()
  .catch((error) => {
    console.error("✗", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(closeDriver);

/**
 * Rebuilds every member's PaidTotal from the Payments table.
 * Run it if anyone added, edited or deleted payments directly in the database.
 *
 *   npm run db:recalc
 */
import { loadEnvConfig } from "@next/env";
import { closeDriver, databaseMode } from "@/lib/db/connection";
import { recalculatePaidTotals } from "@/lib/db/payments";

loadEnvConfig(process.cwd());

async function main() {
  if (databaseMode() !== "postgres") {
    console.error("✗ Set DATABASE_URL in .env.local first.");
    process.exit(1);
  }
  const fixed = await recalculatePaidTotals();
  console.log(fixed === 0 ? "✓ All totals were already correct." : `✓ Fixed ${fixed} member total(s).`);
}

main()
  .catch((error) => {
    console.error("✗", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(closeDriver);

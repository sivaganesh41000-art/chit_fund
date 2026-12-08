/**
 * Creates the app's tables and columns in your Postgres database (safe to re-run:
 * it only adds what is missing and never deletes or changes existing columns).
 *
 *   npm run db:setup
 *
 * Needs DATABASE_ADMIN_URL (the "postgres" connection string) in .env.local, or
 * DATABASE_URL while that is still the admin login. The app's own login (chitfund_app)
 * cannot change tables, which is the point.
 */
import { loadEnvConfig } from "@next/env";
import { PostgresDriver } from "@/lib/db/postgres-driver";
import { schemaDDL } from "@/lib/db/sql";

loadEnvConfig(process.cwd());

async function main() {
  const url = process.env.DATABASE_ADMIN_URL || process.env.DATABASE_URL;
  if (!url) {
    console.error("✗ Set DATABASE_URL in .env.local first (see .env.example).");
    process.exit(1);
  }
  const db = new PostgresDriver(url);
  try {
    for (const statement of schemaDDL()) await db.execute(statement);
  } finally {
    await db.close();
  }
  console.log("✓ Database is ready. Next: npm run db:seed (optional demo data).");
}

main().catch((error) => {
  console.error("✗", error instanceof Error ? error.message : error);
  console.error("  Check DATABASE_ADMIN_URL / DATABASE_URL (password, host and port) in .env.local.");
  process.exit(1);
});

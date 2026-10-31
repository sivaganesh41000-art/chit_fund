/**
 * Fills your database with demo data (~770 records).
 *
 *   npm run db:seed              # refuses if the database already has groups
 *   npm run db:seed -- --reset   # PERMANENTLY deletes all records in the app's tables first
 *   npm run db:seed -- --users-only   # only the owner and collector logins (start on real data)
 *
 * Login emails/passwords come from SEED_* in .env.local (defaults in src/lib/db/seed.ts).
 */
import { loadEnvConfig } from "@next/env";
import { closeDriver, databaseMode, getDriver } from "@/lib/db/connection";
import { SCHEMA, T } from "@/lib/db/schema";
import { seedDatabase, seedLogins, seedUsers } from "@/lib/db/seed";

loadEnvConfig(process.cwd());

async function main() {
  if (databaseMode() !== "postgres") {
    console.error("✗ Set DATABASE_URL in .env.local first.");
    console.error("  (Without it, `npm run dev` already runs on built-in demo data.)");
    process.exit(1);
  }
  const db = await getDriver();
  const reset = process.argv.includes("--reset");
  const logins = seedLogins();

  if (process.argv.includes("--users-only")) {
    if ((await db.select(T.users, { maxRecords: 1, fields: [SCHEMA[0]!.fields[0]!.name] })).length > 0) {
      console.error("✗ The database already has users; nothing was added.");
      process.exit(1);
    }
    await seedUsers(db);
    console.log(`✓ Created logins. Owner: ${logins.owner.email} · Collector: ${logins.collector.email}`);
    return;
  }

  const existing = await db.select(T.groups, { maxRecords: 1, fields: [SCHEMA[1]!.fields[0]!.name] });
  if (existing.length > 0 && !reset) {
    console.error("✗ The database already has data. Re-run with --reset to delete every record in the app's tables and reseed.");
    process.exit(1);
  }

  if (reset) {
    for (const table of [...SCHEMA].reverse()) {
      const rows = await db.select(table.name, { fields: [table.fields[0]!.name] });
      await db.destroy(table.name, rows.map((r) => r.id));
      console.log(`- cleared ${table.name} (${rows.length})`);
    }
  }

  const counts = await seedDatabase(db, { log: (m) => console.log(`  ${m}`) });
  console.table(counts);

  console.log(`✓ Seeded. Owner login: ${logins.owner.email} · Collector login: ${logins.collector.email}`);
  console.log("  Passwords are SEED_OWNER_PASSWORD / SEED_COLLECTOR_PASSWORD (or the defaults in src/lib/db/seed.ts).");
}

main()
  .catch((error) => {
    console.error("✗", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(closeDriver);

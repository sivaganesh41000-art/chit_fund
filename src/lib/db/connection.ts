import { clearCache } from "./cache";
import type { Driver } from "./driver";
import { ConfigError } from "./errors";
import { MemoryDriver } from "./memory-driver";
import { PostgresDriver } from "./postgres-driver";

export type DatabaseMode = "postgres" | "demo";

/**
 * "postgres" when DATABASE_URL is set. Without it, local development falls back
 * to an in-memory demo database; production refuses to start with fake data
 * unless ALLOW_DEMO_DATA=true is set on purpose.
 */
export function databaseMode(): DatabaseMode {
  if (process.env.DATABASE_URL) return "postgres";
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_DEMO_DATA !== "true") {
    throw new ConfigError("The database is not configured. Set DATABASE_URL.");
  }
  return "demo";
}

const g = globalThis as { __chitfundDriver?: Promise<Driver> };

/** The process-wide driver (kept on globalThis so dev hot-reloads reuse it). */
export function getDriver(): Promise<Driver> {
  g.__chitfundDriver ??= createDriver().catch((error) => {
    g.__chitfundDriver = undefined;
    throw error;
  });
  return g.__chitfundDriver;
}

async function createDriver(): Promise<Driver> {
  if (databaseMode() === "postgres") return new PostgresDriver(process.env.DATABASE_URL!);
  const { seedDatabase } = await import("./seed");
  const driver = new MemoryDriver();
  await seedDatabase(driver);
  return driver;
}

/** Swap the driver (tests, scripts). Also clears cached reads. */
export function setDriver(driver: Driver) {
  g.__chitfundDriver = Promise.resolve(driver);
  clearCache();
}

/** Close the database connection so scripts can exit. */
export async function closeDriver() {
  const driver = await g.__chitfundDriver?.catch(() => undefined);
  g.__chitfundDriver = undefined;
  if (driver instanceof PostgresDriver) await driver.close();
}

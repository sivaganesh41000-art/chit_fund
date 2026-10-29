import { AirtableDriver } from "./airtable-driver";
import { clearCache } from "./cache";
import type { Driver } from "./driver";
import { ConfigError } from "./errors";
import { MemoryDriver } from "./memory-driver";

export type DatabaseMode = "airtable" | "demo";

/**
 * "airtable" when credentials are set. Without them, local development falls back
 * to an in-memory demo database; production refuses to start with fake data
 * unless ALLOW_DEMO_DATA=true is set on purpose.
 */
export function databaseMode(): DatabaseMode {
  if (process.env.AIRTABLE_TOKEN && process.env.AIRTABLE_BASE_ID) return "airtable";
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_DEMO_DATA !== "true") {
    throw new ConfigError("Airtable is not configured. Set AIRTABLE_TOKEN and AIRTABLE_BASE_ID.");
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
  if (databaseMode() === "airtable") {
    return new AirtableDriver(process.env.AIRTABLE_TOKEN!, process.env.AIRTABLE_BASE_ID!);
  }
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

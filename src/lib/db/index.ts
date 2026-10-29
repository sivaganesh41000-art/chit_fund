/**
 * Server-only entry point of the data layer. UI code imports from "@/lib/db";
 * the Airtable token never reaches the browser because this module refuses to
 * be bundled into client components.
 */
import "server-only";

export * from "./auctions";
export { databaseMode } from "./connection";
export * from "./customers";
export { ConfigError, DomainError } from "./errors";
export * from "./groups";
export * from "./memberships";
export * from "./notifications";
export * from "./payments";
export * from "./settings";
export type * from "./types";
export * from "./users";

import { describe, expect, it } from "vitest";
import { MemoryDriver } from "@/lib/db/memory-driver";
import { schemaDDL, toWhere } from "@/lib/db/sql";

const where = (table: string, filter: Parameters<typeof toWhere>[1]) => {
  const params: unknown[] = [];
  return { sql: toWhere(table, filter, params), params };
};

describe("toWhere", () => {
  it("compiles equality, booleans and lists with typed parameters", () => {
    expect(where("Payments", { field: "GroupId", eq: "rec1" })).toEqual({ sql: '"GroupId" = $1::text', params: ["rec1"] });
    expect(where("Payments", { field: "MonthNo", eq: 3 })).toEqual({ sql: '"MonthNo" = $1::integer', params: [3] });
    expect(where("NotificationLog", { field: "Read", eq: false }).sql).toBe('"Read" IS NOT TRUE');
    expect(where("Users", { field: "Active", eq: true }).sql).toBe('"Active" IS TRUE');
    expect(where("Payments", { field: "GroupId", in: ["a", "b"] })).toEqual({ sql: '"GroupId" = ANY($1::text[])', params: [["a", "b"]] });
    expect(where("Payments", { field: "GroupId", in: [] }).sql).toBe("FALSE");
  });

  it("compares phone fields on digits only", () => {
    expect(where("Customers", { field: "Phone", digitsEq: "98400-12345" })).toEqual({
      sql: `regexp_replace(coalesce("Phone", ''), '[^0-9]', '', 'g') = $1::text`,
      params: ["9840012345"],
    });
  });

  it("compiles inclusive date ranges and nesting", () => {
    expect(
      where("Payments", { and: [{ field: "GroupId", eq: "g" }, { field: "PaidOn", from: "2026-10-01", to: "2026-10-31" }] }),
    ).toEqual({
      sql: '("GroupId" = $1::text AND ("PaidOn"::date >= $2::date AND "PaidOn"::date <= $3::date))',
      params: ["g", "2026-10-01", "2026-10-31"],
    });
    expect(where("NotificationLog", { field: "SentAt", from: "2026-10-01" }).sql).toBe(
      `("SentAt" AT TIME ZONE 'UTC')::date >= $1::date`,
    );
  });

  it("keeps user text out of the SQL and rejects unknown fields", () => {
    expect(where("Customers", { field: "Name", eq: "O'Brien \ x" }).sql).toBe('"Name" = $1::text');
    expect(() => where("Customers", { field: 'Bad"Name', eq: "x" })).toThrow();
  });
});

describe("schemaDDL", () => {
  it("creates every table with row level security on", () => {
    const ddl = schemaDDL();
    expect(ddl).toContain('ALTER TABLE "Users" ADD COLUMN IF NOT EXISTS "Active" boolean NOT NULL DEFAULT false');
    expect(ddl).toContain('ALTER TABLE "Payments" ADD COLUMN IF NOT EXISTS "PaidOn" date');
    expect(ddl.filter((s) => s.includes("ENABLE ROW LEVEL SECURITY"))).toHaveLength(9);
  });

  it("takes every right away from Supabase's public API roles", () => {
    const revoke = schemaDDL().at(-2)!;
    expect(revoke).toContain('REVOKE ALL ON TABLE "Users", "Groups", "Customers"');
    for (const name of ["Payments", "Settings", "NotificationLog", "Auctions", "Memberships"]) expect(revoke).toContain(`"${name}"`);
    expect(revoke).toContain("FROM anon, authenticated");
    expect(revoke).toContain("ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES");
  });

  it("gives the app's own login row rights only, with an RLS policy per table", () => {
    const app = schemaDDL().at(-1)!;
    expect(app).toContain('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "Users"');
    expect(app).not.toMatch(/TRUNCATE|ALL PRIVILEGES|BYPASSRLS/);
    expect(app.match(/CREATE POLICY app_rows/g)).toHaveLength(9);
  });
});

describe("MemoryDriver", () => {
  it("filters, sorts and projects like the Postgres driver", async () => {
    const db = new MemoryDriver();
    await db.create("P", [
      { G: "a", Amt: 5, Day: "2026-10-03", Read: false },
      { G: "b", Amt: 9, Day: "2026-09-30", Read: true },
      { G: "a", Amt: 1, Day: "2026-10-20" },
    ]);
    const rows = await db.select("P", {
      filter: { and: [{ field: "G", eq: "a" }, { field: "Day", from: "2026-10-01" }] },
      sort: [{ field: "Amt", direction: "desc" }],
      fields: ["Amt"],
    });
    expect(rows.map((r) => r.fields)).toEqual([{ Amt: 5 }, { Amt: 1 }]);
    // Unchecked checkboxes are "missing", as in Postgres.
    expect(await db.select("P", { filter: { field: "Read", eq: false } })).toHaveLength(2);

    await db.create("C", [{ Phone: "(984) 001-2345" }]);
    expect(await db.select("C", { filter: { field: "Phone", digitsEq: "9840012345" } })).toHaveLength(1);
  });
});
